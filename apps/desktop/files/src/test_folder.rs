//! The folder a test works in.

use std::fs;
use std::path::PathBuf;

/// An empty folder of its own, removed with what is in it when it is dropped, also after a panic.
/// The test keeps it for as long as it uses the path.
pub(crate) struct Folder(pub(crate) PathBuf);

impl Folder {
    pub(crate) fn new(name: &str) -> Self {
        let path =
            std::env::temp_dir().join(format!("cartouche-files-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&path);
        fs::create_dir(&path).unwrap();
        Folder(path)
    }

    pub(crate) fn file(&self, name: &str, content: &str) -> PathBuf {
        let path = self.0.join(name);
        fs::write(&path, content).unwrap();
        path
    }

    pub(crate) fn names(&self) -> Vec<String> {
        let mut names: Vec<_> = fs::read_dir(&self.0)
            .unwrap()
            .map(|entry| entry.unwrap().file_name().into_string().unwrap())
            .collect();
        names.sort();
        names
    }
}

impl Drop for Folder {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn leaves_nothing_behind_also_after_a_panic() {
        let mut path = PathBuf::new();
        let panicked = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let folder = Folder::new("guard");
            folder.file("a", "x");
            path = folder.0.clone();
            panic!("as a failing assertion");
        }));

        assert!(panicked.is_err());
        assert!(!path.as_os_str().is_empty());
        assert!(!path.exists());
    }
}
