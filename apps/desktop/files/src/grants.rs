use std::path::{Path, PathBuf};

use crate::{Code, Error};

/// Names a file the user chose. It says nothing about the path.
pub type Id = u32;

/// The paths the user chose in a dialog, opened with the app or dropped on it, for as long as the
/// app runs. Nothing else can be read or written through an [`Id`].
#[derive(Debug, Default)]
pub struct Grants {
    paths: Vec<PathBuf>,
}

impl Grants {
    /// Only for a path the user chose. A file chosen again keeps its number, also under another
    /// spelling of its path, such as a symbolic link to it.
    pub fn grant(&mut self, path: PathBuf) -> Id {
        let real = std::fs::canonicalize(&path).ok();
        let same = |known: &PathBuf| {
            *known == path || (real.is_some() && std::fs::canonicalize(known).ok() == real)
        };
        let index = match self.paths.iter().position(same) {
            Some(index) => index,
            None => {
                self.paths.push(path);
                self.paths.len() - 1
            }
        };
        Id::try_from(index).expect("fewer than four billion files")
    }

    pub fn path(&self, id: Id) -> Result<&Path, Error> {
        self.paths
            .get(id as usize)
            .map(PathBuf::as_path)
            .ok_or_else(|| Error::new(Code::Denied, "This file was not chosen by the user."))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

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
        let folder = std::env::temp_dir().join(format!("cartouche-grants-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        let file = folder.join("a");
        let link = folder.join("b");
        std::fs::write(&file, "x").unwrap();
        let _ = std::fs::remove_file(&link);
        std::os::unix::fs::symlink(&file, &link).unwrap();
        let mut grants = Grants::default();

        assert_eq!(grants.grant(file), grants.grant(link));
    }
}
