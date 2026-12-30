use std::collections::HashMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use crate::error::name_of;
use crate::{Code, Error};

/// Names a file or a folder. It says nothing about the path.
pub type Id = u32;

#[derive(Debug)]
struct Grant {
    path: PathBuf,
    folder: bool,
    /// The folder the user chose, for what is known only from it: at every use the path still has
    /// to resolve to itself inside that folder (ADR 0020).
    within: Option<PathBuf>,
}

/// The paths the user chose in a dialog, opened with the app or dropped on it, and what was listed
/// in a chosen folder or opened by a reference, for as long as the app runs. Nothing else can be reached through an [`Id`].
#[derive(Debug, Default)]
pub struct Grants {
    grants: Vec<Grant>,
    /// The files and folders known from a listing, by their path.
    listed: HashMap<(PathBuf, bool), Id>,
    /// The files a listing held, with their path in it and the chosen folder: only these are
    /// renamed.
    entries: HashMap<Id, (PathBuf, PathBuf)>,
}

impl Grants {
    /// Only for a path the user chose. A file chosen again keeps its number, also under another
    /// spelling of its path, such as a symbolic link to it.
    pub fn grant(&mut self, path: PathBuf) -> Id {
        let real = fs::canonicalize(&path).ok();
        let listed = |of: &Path| self.listed.get(&(of.to_path_buf(), false)).copied();
        let known = listed(&path)
            .or_else(|| real.as_deref().and_then(listed))
            .or_else(|| {
                self.chosen()
                    .find(|(_, known)| {
                        **known == path || (real.is_some() && fs::canonicalize(known).ok() == real)
                    })
                    .map(|(id, _)| id)
            });
        match known {
            // Chosen by itself, it is reached as any other chosen file.
            Some(id) => {
                self.grants[id as usize].within = None;
                id
            }
            None => self.push(path, false, None),
        }
    }

    /// Only for a folder the user chose, as `canonicalize` names it.
    pub fn grant_folder(&mut self, path: PathBuf) -> Id {
        let within = Some(path.clone());
        self.know(path, true, within)
    }

    /// Only for what a listing of the chosen folder `root` holds. A file the user chose by itself
    /// keeps its number and stays reached as before.
    pub fn grant_listed(&mut self, root: &Path, files: Vec<PathBuf>) -> Vec<Id> {
        let chosen: HashMap<PathBuf, Id> = self
            .chosen()
            .filter_map(|(id, path)| Some((fs::canonicalize(path).ok()?, id)))
            .collect();
        files
            .into_iter()
            .map(|path| {
                let id = match chosen.get(&path) {
                    Some(&id) => id,
                    None => self.know(path.clone(), false, Some(root.to_path_buf())),
                };
                self.entries.insert(id, (path, root.to_path_buf()));
                id
            })
            .collect()
    }

    /// Only for the file a document named, which was opened inside the folder `reach`, by the path
    /// `canonicalize` gives. One that is known keeps its number and what binds it; a new one is bound
    /// to `reach`, and nothing beside it is granted.
    pub fn grant_linked(&mut self, reach: &Path, path: PathBuf) -> Id {
        let known = self.listed.get(&(path.clone(), false)).copied();
        let known = known.or_else(|| {
            self.chosen()
                .find(|(_, chosen)| fs::canonicalize(chosen).is_ok_and(|real| real == path))
                .map(|(id, _)| id)
        });
        known.unwrap_or_else(|| self.know(path, false, Some(reach.to_path_buf())))
    }

    /// The folders the user chose, without those that only a listing holds.
    pub fn opened_folders(&self) -> Vec<PathBuf> {
        self.grants
            .iter()
            .filter(|grant| grant.folder && grant.within.as_ref() == Some(&grant.path))
            .map(|grant| grant.path.clone())
            .collect()
    }

    /// The path of a file of a listing, which still is in its chosen folder, also for one the user
    /// chose by itself.
    pub fn entry(&self, id: Id) -> Result<&Path, Error> {
        let (path, root) = self
            .entries
            .get(&id)
            .ok_or_else(|| Error::new(Code::Denied, "This file was not listed in a folder."))?;
        still_inside(root, path)?;
        Ok(path)
    }

    /// The file of `id` has the path `path` now; it keeps its number.
    pub fn renamed(&mut self, id: Id, path: PathBuf) {
        let Some((old, _)) = self.entries.get_mut(&id) else {
            return;
        };
        let old = std::mem::replace(old, path.clone());
        if self.listed.get(&(old.clone(), false)) == Some(&id) {
            self.listed.remove(&(old, false));
        }
        self.listed.insert((path.clone(), false), id);
        self.grants[id as usize].path = path;
    }

    /// The number of a folder inside the chosen folder `root`, as a listing holds it.
    pub fn grant_subfolder(&mut self, root: &Path, path: PathBuf) -> Id {
        self.know(path, true, Some(root.to_path_buf()))
    }

    /// The path of a file.
    pub fn path(&self, id: Id) -> Result<&Path, Error> {
        let grant = self
            .grants
            .get(id as usize)
            .filter(|grant| !grant.folder)
            .ok_or_else(|| Error::new(Code::Denied, "This file was not chosen by the user."))?;
        if let Some(root) = &grant.within {
            still_inside(root, &grant.path)?;
        }
        Ok(&grant.path)
    }

    /// The path of a folder, and the chosen folder it is in.
    pub fn folder(&self, id: Id) -> Result<(&Path, &Path), Error> {
        let (path, root) = self
            .grants
            .get(id as usize)
            .filter(|grant| grant.folder)
            .and_then(|grant| Some((&grant.path, grant.within.as_ref()?)))
            .ok_or_else(|| Error::new(Code::Denied, "This folder was not chosen by the user."))?;
        still_inside(root, path)?;
        Ok((path, root))
    }

    /// The files the user chose by themselves and that no listing held.
    fn chosen(&self) -> impl Iterator<Item = (Id, &PathBuf)> {
        self.grants
            .iter()
            .enumerate()
            .filter(|(_, grant)| !grant.folder && grant.within.is_none())
            .map(|(index, grant)| (id_of(index), &grant.path))
    }

    /// A listed path keeps its number; it is bound to the folder listed last.
    fn know(&mut self, path: PathBuf, folder: bool, within: Option<PathBuf>) -> Id {
        let key = (path, folder);
        if let Some(&id) = self.listed.get(&key) {
            let grant = &mut self.grants[id as usize];
            // What was chosen by itself stays so.
            if grant.within.is_some() {
                grant.within = within;
            }
            return id;
        }
        let id = self.push(key.0.clone(), folder, within);
        self.listed.insert(key, id);
        id
    }

    fn push(&mut self, path: PathBuf, folder: bool, within: Option<PathBuf>) -> Id {
        self.grants.push(Grant {
            path,
            folder,
            within,
        });
        id_of(self.grants.len() - 1)
    }
}

fn id_of(index: usize) -> Id {
    Id::try_from(index).expect("fewer than four billion files")
}

/// Fails with `denied` when `path` no longer resolves to itself inside `root`, as after it or a
/// folder above it was replaced by a link. What is gone is left to the caller to miss.
fn still_inside(root: &Path, path: &Path) -> Result<(), Error> {
    let denied = || {
        Error::new(
            Code::Denied,
            format!("{} is no longer in the folder.", name_of(path)),
        )
    };
    // The deepest part that exists; below it there is nothing that could be a link.
    for part in path.ancestors() {
        match fs::symlink_metadata(part) {
            Ok(_) => {
                let real = fs::canonicalize(part).map_err(|_| denied())?;
                return if real == part && path.starts_with(root) {
                    Ok(())
                } else {
                    Err(denied())
                };
            }
            Err(error)
                if matches!(
                    error.kind(),
                    io::ErrorKind::NotFound | io::ErrorKind::NotADirectory
                ) => {}
            Err(error) => return Err(Error::io(path, &error)),
        }
    }
    Err(denied())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_folder::Folder;

    #[test]
    fn knows_only_what_was_granted() {
        let mut grants = Grants::default();
        assert_eq!(grants.path(0).unwrap_err().code, Code::Denied);

        let a = grants.grant("/a".into());
        let b = grants.grant("/b".into());

        assert_eq!(grants.path(a).unwrap(), Path::new("/a"));
        assert_eq!(grants.path(b).unwrap(), Path::new("/b"));
        assert_eq!(grants.grant("/a".into()), a);
        assert_eq!(grants.path(b + 1).unwrap_err().code, Code::Denied);
    }

    #[cfg(unix)]
    #[test]
    fn gives_a_file_and_a_link_to_it_one_number() {
        let folder = Folder::new("grants");
        let file = folder.file("a", "x");
        let link = folder.0.join("b");
        std::os::unix::fs::symlink(&file, &link).unwrap();
        let mut grants = Grants::default();

        assert_eq!(grants.grant(file), grants.grant(link));
    }

    /// A chosen folder with a file in a folder below it, and a file outside.
    fn tree(name: &str) -> (Folder, PathBuf, PathBuf) {
        let folder = Folder::new(name);
        let root = fs::canonicalize(&folder.0).unwrap().join("root");
        fs::create_dir_all(root.join("sub")).unwrap();
        let file = root.join("sub").join("a");
        fs::write(&file, "x").unwrap();
        folder.file("outside", "secret");
        (folder, root, file)
    }

    #[test]
    fn gives_folders_and_files_numbers_of_their_own_that_stay() {
        let (_folder, root, file) = tree("numbers");
        let mut grants = Grants::default();

        let folder = grants.grant_folder(root.clone());
        let sub = grants.grant_subfolder(&root, root.join("sub"));
        let listed = grants.grant_listed(&root, vec![file.clone()]);

        assert_eq!(grants.path(folder).unwrap_err().code, Code::Denied);
        assert_eq!(grants.path(sub).unwrap_err().code, Code::Denied);
        assert_eq!(grants.folder(listed[0]).unwrap_err().code, Code::Denied);
        assert_eq!(grants.folder(99).unwrap_err().code, Code::Denied);
        assert_eq!(grants.folder(sub).unwrap().1, root);
        assert_eq!(grants.grant_folder(root.clone()), folder);
        assert_eq!(grants.grant_listed(&root, vec![file.clone()]), listed);
        assert_eq!(grants.grant(file), listed[0]);
    }

    #[test]
    fn gives_a_chosen_file_that_is_listed_its_number() {
        let (_folder, root, file) = tree("chosen-first");
        let mut grants = Grants::default();
        let chosen = grants.grant(file.clone());

        assert_eq!(grants.grant_listed(&root, vec![file]), [chosen]);
    }

    #[test]
    fn grants_a_linked_file_alone() {
        let (_folder, root, file) = tree("linked");
        let mut grants = Grants::default();
        let open = grants.grant(root.join("open"));

        let id = grants.grant_linked(&root, file.clone());

        assert_eq!(grants.path(id).unwrap(), file);
        // No file to rename or delete, no folder, and no number after it.
        assert_eq!(grants.entry(id).unwrap_err().code, Code::Denied);
        assert_eq!(grants.folder(id).unwrap_err().code, Code::Denied);
        assert_eq!(grants.path(id + 1).unwrap_err().code, Code::Denied);
        assert!(grants.opened_folders().is_empty());
        assert_ne!(id, open);
        // One file has one number, whichever way it comes.
        assert_eq!(grants.grant_linked(&root, file.clone()), id);
        assert_eq!(grants.grant_listed(&root, vec![file.clone()]), [id]);
        assert_eq!(grants.grant(file), id);
    }

    #[test]
    fn gives_a_chosen_file_that_is_linked_its_number() {
        let (_folder, root, file) = tree("linked-chosen");
        let mut grants = Grants::default();
        let chosen = grants.grant(file.clone());

        assert_eq!(grants.grant_linked(&root, file), chosen);
    }

    #[test]
    fn names_the_folders_the_user_opened_and_none_of_a_listing() {
        let (_folder, root, _file) = tree("opened-folders");
        let mut grants = Grants::default();
        grants.grant_folder(root.clone());
        let sub = root.join("sub");
        grants.grant_subfolder(&root, sub.clone());
        assert_eq!(grants.opened_folders(), std::slice::from_ref(&root));

        grants.grant_folder(sub.clone());
        assert_eq!(grants.opened_folders(), [root, sub]);
    }

    #[cfg(unix)]
    #[test]
    fn refuses_a_linked_file_that_was_replaced_by_a_link() {
        let (folder, root, file) = tree("linked-swap");
        let mut grants = Grants::default();
        let id = grants.grant_linked(&root, file.clone());

        fs::remove_file(&file).unwrap();
        std::os::unix::fs::symlink(folder.0.join("outside"), &file).unwrap();

        assert_eq!(grants.path(id).unwrap_err().code, Code::Denied);
    }

    #[test]
    fn keeps_the_number_of_a_renamed_file() {
        let (_folder, root, file) = tree("renamed");
        let mut grants = Grants::default();
        let id = grants.grant_listed(&root, vec![file.clone()])[0];
        let new = root.join("sub").join("b");
        fs::rename(&file, &new).unwrap();

        grants.renamed(id, new.clone());

        assert_eq!(grants.path(id).unwrap(), new);
        assert_eq!(grants.entry(id).unwrap(), new);
        assert_eq!(grants.grant_listed(&root, vec![new]), [id]);
        // The old name is another file now.
        assert_ne!(grants.grant_listed(&root, vec![file])[0], id);
    }

    #[test]
    fn renames_only_what_a_listing_held() {
        let (_folder, root, file) = tree("unlisted");
        let mut grants = Grants::default();
        let chosen = grants.grant(file.clone());
        let folder = grants.grant_folder(root.clone());

        for id in [chosen, folder, 99] {
            assert_eq!(grants.entry(id).unwrap_err().code, Code::Denied);
        }
        // Listed, it is one of the folder, under the number it has.
        assert_eq!(grants.grant_listed(&root, vec![file.clone()]), [chosen]);
        assert_eq!(grants.entry(chosen).unwrap(), file);
    }

    #[test]
    fn misses_a_listed_file_that_is_gone() {
        let (_folder, root, file) = tree("removed");
        let mut grants = Grants::default();
        let id = grants.grant_listed(&root, vec![file.clone()])[0];

        fs::remove_dir_all(root.join("sub")).unwrap();

        assert_eq!(grants.path(id).unwrap(), file);
        assert_eq!(crate::stamp(&file).unwrap(), None);
    }

    #[cfg(unix)]
    #[test]
    fn refuses_what_was_replaced_by_a_link_after_the_listing() {
        use std::os::unix::fs::symlink;
        let (folder, root, file) = tree("swapped");
        let mut grants = Grants::default();
        let id = grants.grant_listed(&root, vec![file.clone()])[0];
        let sub = grants.grant_subfolder(&root, root.join("sub"));
        let outside = fs::canonicalize(&folder.0).unwrap().join("outside");

        fs::remove_file(&file).unwrap();
        symlink(&outside, &file).unwrap();
        assert_eq!(grants.path(id).unwrap_err().code, Code::Denied);
        // A link to nothing is one too.
        fs::remove_file(&file).unwrap();
        symlink(folder.0.join("nothing"), &file).unwrap();
        assert_eq!(grants.path(id).unwrap_err().code, Code::Denied);

        // The folder above it, with the target still inside the chosen one.
        fs::rename(root.join("sub"), root.join("moved")).unwrap();
        symlink(root.join("moved"), root.join("sub")).unwrap();
        assert_eq!(grants.path(id).unwrap_err().code, Code::Denied);
        assert_eq!(grants.folder(sub).unwrap_err().code, Code::Denied);
    }

    #[cfg(unix)]
    #[test]
    fn reaches_a_file_as_before_once_the_user_chose_it_by_itself() {
        let (folder, root, file) = tree("freed");
        let mut grants = Grants::default();
        let id = grants.grant_listed(&root, vec![file.clone()])[0];

        grants.grant(file.clone());
        fs::remove_file(&file).unwrap();
        std::os::unix::fs::symlink(folder.0.join("outside"), &file).unwrap();

        assert_eq!(grants.path(id).unwrap(), file);
        assert_eq!(grants.grant_listed(&root, vec![file.clone()]), [id]);
        assert!(grants.path(id).is_ok());
    }
}
