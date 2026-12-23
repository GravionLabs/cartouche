//! The files named on a command line.

use std::ffi::OsString;
use std::path::{Path, PathBuf};

/// The arguments without the name of the program, resolved against `folder`, the folder the program
/// was started in; options are no files.
pub fn requested_paths(arguments: impl Iterator<Item = OsString>, folder: &Path) -> Vec<PathBuf> {
    arguments
        .filter(|argument| !argument.is_empty() && !argument.to_string_lossy().starts_with('-'))
        .map(|argument| folder.join(argument))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_files_and_leaves_options_out() {
        let folder = std::env::temp_dir();
        let arguments = ["a.uml.yaml", "--flag", "", "b.er.yaml"].map(OsString::from);

        assert_eq!(
            requested_paths(arguments.into_iter(), &folder),
            [folder.join("a.uml.yaml"), folder.join("b.er.yaml")]
        );
    }
}
