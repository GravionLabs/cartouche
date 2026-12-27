//! The files the user opened or saved before, the newest first, kept in a file of the app's own so
//! that they can be opened again after a restart. An entry is named by an id that says nothing
//! about its path, and only what is on the list can be opened by one.

use std::collections::hash_map::DefaultHasher;
use std::fs;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};

use crate::{Code, Error, Expect};

/// How many files are kept.
pub const LIMIT: usize = 10;

#[derive(Debug)]
pub struct Recent {
    store: PathBuf,
    paths: Vec<PathBuf>,
}

impl Recent {
    /// The list kept in `store`; empty when there is none or it cannot be read.
    pub fn load(store: PathBuf) -> Self {
        let paths = fs::read_to_string(&store)
            .unwrap_or_default()
            .lines()
            .map(PathBuf::from)
            .filter(|path| path.is_absolute())
            .take(LIMIT)
            .collect();
        Recent { store, paths }
    }

    /// The id and the name of each file.
    pub fn entries(&self) -> Vec<(String, String)> {
        self.paths
            .iter()
            .map(|path| (id_of(path), crate::error::name_of(path)))
            .collect()
    }

    /// Only for a path the user chose. It moves to the front.
    pub fn add(&mut self, path: &Path) -> Result<(), Error> {
        let path = &plain(path);
        // One line per path: what cannot be written as one is not kept.
        if path.to_str().is_none_or(|text| text.contains(['\n', '\r'])) {
            return Ok(());
        }
        self.paths.retain(|known| known != path);
        self.paths.insert(0, path.to_path_buf());
        self.paths.truncate(LIMIT);
        self.write()
    }

    pub fn path(&self, id: &str) -> Result<PathBuf, Error> {
        self.paths
            .iter()
            .find(|path| id_of(path) == id)
            .cloned()
            .ok_or_else(|| {
                Error::new(
                    Code::Denied,
                    "This file is not on the list of recent files.",
                )
            })
    }

    /// A file of the list that has a new name keeps its place; another one is not added.
    pub fn rename(&mut self, old: &Path, new: &Path) -> Result<(), Error> {
        let (old, new) = (plain(old), plain(new));
        if old == new || !self.paths.contains(&old) {
            return Ok(());
        }
        self.paths.retain(|known| *known != new);
        if let Some(at) = self.paths.iter().position(|known| *known == old) {
            self.paths[at] = new;
        }
        self.write()
    }

    pub fn remove(&mut self, path: &Path) -> Result<(), Error> {
        self.paths.retain(|known| known != path);
        self.write()
    }

    fn write(&self) -> Result<(), Error> {
        if let Some(folder) = self.store.parent() {
            fs::create_dir_all(folder).map_err(|error| Error::io(folder, &error))?;
        }
        let text: String = self
            .paths
            .iter()
            .filter_map(|path| path.to_str())
            .map(|path| format!("{path}\n"))
            .collect();
        crate::write(&self.store, text.as_bytes(), Expect::Anything).map(|_| ())
    }
}

/// A path of a disk as a dialog names it: Windows' `canonicalize`, which a listed folder went
/// through, writes `\\?\C:\…`, and the file would else be on the list twice.
pub(crate) fn plain(path: &Path) -> PathBuf {
    path.to_str()
        .and_then(|text| text.strip_prefix(r"\\?\"))
        .filter(|rest| rest.as_bytes().get(1) == Some(&b':'))
        .map_or_else(|| path.to_path_buf(), PathBuf::from)
}

/// Names a path without saying anything about it; the same in every run of one build.
pub(crate) fn id_of(path: &Path) -> String {
    let mut hasher = DefaultHasher::new();
    path.hash(&mut hasher);
    format!("{:016x}", hasher.finish())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_folder::Folder;

    fn file(n: usize) -> PathBuf {
        std::env::temp_dir().join(format!("{n}.uml.yaml"))
    }

    fn names(recent: &Recent) -> Vec<String> {
        recent.entries().into_iter().map(|(_, name)| name).collect()
    }

    #[test]
    fn keeps_the_last_ten_over_a_restart_the_newest_first() {
        let folder = Folder::new("recent");
        let store = folder.0.join("sub").join("recent");
        let mut recent = Recent::load(store.clone());
        for n in 0..12 {
            recent.add(&file(n)).unwrap();
        }
        recent.add(&file(5)).unwrap();

        let again = Recent::load(store);

        assert_eq!(names(&again).len(), LIMIT);
        assert_eq!(names(&again)[..2], ["5.uml.yaml", "11.uml.yaml"]);
        assert!(!names(&again).contains(&"1.uml.yaml".to_string()));
    }

    #[test]
    fn keeps_one_entry_for_the_verbatim_spelling_of_a_windows_path() {
        assert_eq!(plain(Path::new(r"\\?\C:\a")), Path::new(r"C:\a"));
        let share = Path::new(r"\\?\UNC\server\a");
        assert_eq!(plain(share), share);
    }

    #[test]
    fn opens_only_what_is_on_the_list() {
        let folder = Folder::new("listed");
        let mut recent = Recent::load(folder.0.join("recent"));
        recent.add(&file(1)).unwrap();
        let (id, _) = recent.entries().remove(0);

        assert_eq!(recent.path(&id).unwrap(), file(1));
        assert_eq!(
            recent.path(file(1).to_str().unwrap()).unwrap_err().code,
            Code::Denied
        );

        recent.remove(&file(1)).unwrap();
        assert_eq!(recent.path(&id).unwrap_err().code, Code::Denied);
    }

    #[test]
    fn keeps_the_place_of_a_renamed_file_and_adds_none() {
        let folder = Folder::new("recent-renamed");
        let store = folder.0.join("recent");
        let mut recent = Recent::load(store.clone());
        for n in 1..4 {
            recent.add(&file(n)).unwrap();
        }

        recent.rename(&file(2), &file(1)).unwrap();
        recent.rename(&file(7), &file(8)).unwrap();

        assert_eq!(names(&Recent::load(store)), ["3.uml.yaml", "1.uml.yaml"]);
    }

    #[test]
    fn leaves_out_what_is_no_absolute_path() {
        let folder = Folder::new("damaged");
        let store = folder.file("recent", "relative.yaml\n\n");

        assert!(Recent::load(store).entries().is_empty());
    }
}
