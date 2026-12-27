//! A new diagram in a folder of a listing, and a new name for a listed one (ADR 0020). Nothing here
//! ever replaces a file.

use std::fs::{self, OpenOptions};
use std::io::{self, Write as _};
use std::path::{Path, PathBuf};

use crate::error::name_of;
use crate::{Code, Error, export_path, refuse_json};

/// Writes a new file `name` into `folder` and returns its path. A file that is there, also one that
/// appears meanwhile, is left as it is. `patterns` are those of the kinds, each one of `allowed`.
pub fn create(
    folder: &Path,
    name: &str,
    content: &[u8],
    patterns: &[String],
    allowed: &[String],
) -> Result<PathBuf, Error> {
    let path = target(folder, name, &endings(patterns, allowed)?)?;
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
        .map_err(|error| taken(&path, &error))?;
    if let Err(error) = file.write_all(content).and_then(|()| file.sync_all()) {
        drop(file);
        // The file is the one made here; half of it must not stay.
        let _ = fs::remove_file(&path);
        return Err(Error::io(&path, &error));
    }
    Ok(path)
}

/// Gives the file at `path` the name `name` in its folder and returns its new path. The ending stays,
/// and a file of that name is never replaced: the new name is made by a hard link, which the system
/// refuses when there is one already, and only then the old name is removed. A file system without
/// hard links renames nothing.
pub fn rename(
    path: &Path,
    name: &str,
    patterns: &[String],
    allowed: &[String],
) -> Result<PathBuf, Error> {
    let old = name_of(path);
    let endings = endings(patterns, allowed)?;
    let lower = old.to_lowercase();
    let ending = endings
        .iter()
        .filter(|ending| lower.ends_with(ending.as_str()))
        .max_by_key(|ending| ending.len())
        .ok_or_else(|| Error::new(Code::Denied, format!("{old} is no diagram.")))?;
    let folder = path.parent().unwrap_or(Path::new(""));
    let new = target(folder, name, std::slice::from_ref(ending))?;
    let found = fs::symlink_metadata(path).map_err(|error| Error::io(path, &error))?;
    if !found.is_file() {
        return Err(Error::new(Code::Denied, format!("{old} is not a file.")));
    }
    if name == old {
        return Ok(new);
    }
    // Windows removes no write-protected file, and the old name would stay beside the new one.
    if cfg!(windows) && found.permissions().readonly() {
        return Err(Error::new(
            Code::Denied,
            format!("{old} is write-protected."),
        ));
    }
    match fs::hard_link(path, &new) {
        Ok(()) => {
            if let Err(error) = fs::remove_file(path) {
                // Both names are of the one file, so this loses nothing.
                let _ = fs::remove_file(&new);
                return Err(Error::io(path, &error));
            }
        }
        // Only the case of letters changes, on a system that does not tell them apart: the file of
        // the new name is this one.
        Err(error)
            if error.kind() == io::ErrorKind::AlreadyExists
                && name.to_lowercase() == lower
                && !spelled(folder, name)? =>
        {
            fs::rename(path, &new).map_err(|error| Error::io(path, &error))?;
        }
        Err(error) => return Err(taken(&new, &error)),
    }
    Ok(new)
}

/// Whether the folder has an entry spelled exactly `name`.
fn spelled(folder: &Path, name: &str) -> Result<bool, Error> {
    let failed = |error: io::Error| Error::io(folder, &error);
    for entry in fs::read_dir(folder).map_err(failed)? {
        if entry.map_err(failed)?.file_name() == name {
            return Ok(true);
        }
    }
    Ok(false)
}

fn taken(path: &Path, error: &io::Error) -> Error {
    if error.kind() == io::ErrorKind::AlreadyExists {
        let name = name_of(path);
        return Error::new(Code::Other, format!("{name} exists already."));
    }
    Error::io(path, error)
}

/// The endings of `patterns`, in lower case; a pattern that the build does not know is refused.
fn endings(patterns: &[String], allowed: &[String]) -> Result<Vec<String>, Error> {
    if let Some(refused) = patterns.iter().find(|pattern| !allowed.contains(pattern)) {
        return Err(Error::new(
            Code::Denied,
            format!("\"{refused}\" is no pattern of a diagram."),
        ));
    }
    Ok(patterns
        .iter()
        .map(|pattern| pattern.trim_start_matches('*').to_lowercase())
        .collect())
}

/// Where a file of this name goes: a plain name as `export_path` takes it, not hidden, with one of
/// the endings and something before it, and no JSON file (ADR 0005).
fn target(folder: &Path, name: &str, endings: &[String]) -> Result<PathBuf, Error> {
    let path = export_path(folder, name)?;
    let refused = |why: &str| Error::new(Code::Denied, format!("\"{name}\" {why}"));
    if name.starts_with('.') {
        return Err(refused("starts with a dot, which hides a file."));
    }
    // Windows would write `a:b` into a stream of the file `a`.
    if name.contains('\0') || (cfg!(windows) && name.contains(':')) {
        return Err(refused("is no file name."));
    }
    let lower = name.to_lowercase();
    if !endings
        .iter()
        .any(|ending| lower.len() > ending.len() && lower.ends_with(ending.as_str()))
    {
        return Err(refused("does not have the ending of the diagram."));
    }
    refuse_json(&path)?;
    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_folder::Folder;

    fn patterns() -> Vec<String> {
        vec!["*.uml.yaml".into(), "*.uml.json".into(), "*.er.yaml".into()]
    }

    fn made(folder: &Folder, name: &str) -> Result<PathBuf, Error> {
        create(&folder.0, name, b"new", &patterns(), &patterns())
    }

    fn renamed(path: &Path, name: &str) -> Result<PathBuf, Error> {
        rename(path, name, &patterns(), &patterns())
    }

    fn text(path: &Path) -> String {
        fs::read_to_string(path).unwrap()
    }

    const REFUSED: [&str; 10] = [
        "",
        ".",
        "..",
        ".uml.yaml",
        ".a.uml.yaml",
        "../a.uml.yaml",
        "sub/a.uml.yaml",
        "sub\\a.uml.yaml",
        "a.yaml",
        "a.uml.json",
    ];

    #[test]
    fn creates_a_file_and_never_replaces_one() {
        let folder = Folder::new("create");

        let path = made(&folder, "a.uml.yaml").unwrap();
        assert_eq!(path, folder.0.join("a.uml.yaml"));
        assert_eq!(text(&path), "new");

        fs::write(&path, "theirs").unwrap();
        let error = made(&folder, "a.uml.yaml").unwrap_err();
        assert_eq!(error.message, "a.uml.yaml exists already.");
        assert_eq!(text(&path), "theirs");
        assert_eq!(folder.names(), ["a.uml.yaml"]);
    }

    #[test]
    fn creates_nothing_for_a_refused_name_or_pattern() {
        let folder = Folder::new("create-refused");
        for name in REFUSED {
            assert!(made(&folder, name).is_err(), "{name}");
        }
        let asked = [String::from("*.yaml")];
        let error = create(&folder.0, "a.yaml", b"x", &asked, &patterns()).unwrap_err();

        assert_eq!(error.code, Code::Denied);
        assert!(folder.names().is_empty());
    }

    #[test]
    fn renames_a_file_and_keeps_the_ending() {
        let folder = Folder::new("rename");
        let path = folder.file("a.UML.yaml", "a");

        let new = renamed(&path, "b.uml.yaml").unwrap();

        assert_eq!(text(&new), "a");
        assert_eq!(folder.names(), ["b.uml.yaml"]);
        for name in REFUSED.into_iter().chain(["b.er.yaml", "b"]) {
            assert!(renamed(&new, name).is_err(), "{name}");
        }
        assert_eq!(folder.names(), ["b.uml.yaml"]);
    }

    #[test]
    fn renames_no_file_over_another_one() {
        let folder = Folder::new("rename-taken");
        let a = folder.file("a.uml.yaml", "a");
        let b = folder.file("b.uml.yaml", "b");
        fs::create_dir(folder.0.join("c.uml.yaml")).unwrap();

        for name in ["b.uml.yaml", "c.uml.yaml"] {
            let error = renamed(&a, name).unwrap_err();
            assert_eq!(error.message, format!("{name} exists already."));
        }

        assert_eq!((text(&a), text(&b)), ("a".into(), "b".into()));
    }

    #[cfg(unix)]
    #[test]
    fn renames_no_file_over_a_link_to_nothing() {
        let folder = Folder::new("rename-link");
        let a = folder.file("a.uml.yaml", "a");
        std::os::unix::fs::symlink("nowhere", folder.0.join("b.uml.yaml")).unwrap();

        assert!(renamed(&a, "b.uml.yaml").is_err());
        assert!(made(&folder, "b.uml.yaml").is_err());
        assert_eq!(folder.names(), ["a.uml.yaml", "b.uml.yaml"]);
    }

    #[test]
    fn changes_only_the_case_of_letters() {
        let folder = Folder::new("rename-case");
        let a = folder.file("a.uml.yaml", "a");

        renamed(&a, "A.uml.yaml").unwrap();

        assert_eq!(folder.names(), ["A.uml.yaml"]);
    }

    #[test]
    fn keeps_a_name_and_misses_a_file_that_is_gone() {
        let folder = Folder::new("rename-same");
        let a = folder.file("a.uml.yaml", "a");

        assert_eq!(renamed(&a, "a.uml.yaml").unwrap(), a);
        fs::remove_file(&a).unwrap();

        assert_eq!(renamed(&a, "b.uml.yaml").unwrap_err().code, Code::NotFound);
        assert!(folder.names().is_empty());
    }
}
