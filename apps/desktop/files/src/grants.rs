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
    /// Only for a path the user chose. A path chosen again keeps its number.
    pub fn grant(&mut self, path: PathBuf) -> Id {
        let index = match self.paths.iter().position(|known| *known == path) {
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
}
