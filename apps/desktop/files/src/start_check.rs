//! The answer of the app to the check of its start: the desktop check of CI starts it with a diagram
//! and waits to hear that this one was shown.

use std::fs;
use std::io;
use std::path::Path;

/// Writes the path of `shown` into `result`, if it is the file `given` to the app, under whatever
/// spelling; `false`, and nothing written, for another file.
pub fn report_shown(result: &Path, given: &Path, shown: &Path) -> io::Result<bool> {
    let shown = fs::canonicalize(shown)?;
    if fs::canonicalize(given)? != shown {
        return Ok(false);
    }
    let mut line = shown.into_os_string().into_encoded_bytes();
    line.push(b'\n');
    fs::write(result, line)?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_folder::Folder;

    #[test]
    fn writes_the_path_of_the_file_that_was_given() {
        let folder = Folder::new("start-check-same");
        let given = folder.file("a.uml.yaml", "a");
        let result = folder.0.join("result");
        let spelled = folder.0.join(".").join("a.uml.yaml");

        assert!(report_shown(&result, &spelled, &given).unwrap());

        let path = fs::canonicalize(&given).unwrap();
        assert_eq!(
            fs::read_to_string(&result).unwrap(),
            format!("{}\n", path.display())
        );
    }

    #[test]
    fn writes_nothing_for_another_file_or_one_that_is_gone() {
        let folder = Folder::new("start-check-other");
        let given = folder.file("a.uml.yaml", "a");
        let other = folder.file("b.uml.yaml", "b");
        let result = folder.0.join("result");

        assert!(!report_shown(&result, &given, &other).unwrap());
        assert!(report_shown(&result, &given, &folder.0.join("gone")).is_err());
        assert!(report_shown(&result, &folder.0.join("gone"), &given).is_err());

        assert!(!result.exists());
    }

    #[test]
    fn fails_when_the_result_cannot_be_written() {
        let folder = Folder::new("start-check-unwritable");
        let given = folder.file("a.uml.yaml", "a");
        let result = folder.0.join("no-folder").join("result");

        assert!(report_shown(&result, &given, &given).is_err());
    }
}
