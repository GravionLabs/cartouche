use std::path::{self, Component, MAIN_SEPARATOR, Path, PathBuf};

use crate::recent::plain;

/// Where a file is, as the editor shows it: its path, with the home folder as `~`. For display only:
/// nothing is ever opened by it.
pub fn location(path: &Path) -> String {
    in_home(&resolved(&plain(path)), std::env::home_dir())
}

/// The path without `.` and `..`, which name no folder to show. A file named on the command line may
/// have both.
fn resolved(path: &Path) -> PathBuf {
    // Drops `.`, and on Windows also `..`, without the `\\?\` prefix of `canonicalize`.
    let path = path::absolute(path).unwrap_or_else(|_| path.to_owned());
    let parts: Vec<_> = path.components().collect();
    let Some(up) = parts.iter().rposition(|part| *part == Component::ParentDir) else {
        return path;
    };
    // Elsewhere the folder above a link is not the one before it in the path: ask the file system,
    // and only as far as the last `..`, so that a link further down keeps its name.
    let (above, below) = parts.split_at(up + 1);
    match above.iter().collect::<PathBuf>().canonicalize() {
        Ok(mut folder) => {
            folder.extend(below);
            folder
        }
        Err(_) => path,
    }
}

fn in_home(path: &Path, home: Option<PathBuf>) -> String {
    // Folder by folder, so that `/home/ann` is no part of `/home/anna`.
    let below = home
        .filter(|home| home.parent().is_some())
        .and_then(|home| path.strip_prefix(home).ok());
    match below {
        Some(rest) if !rest.as_os_str().is_empty() => {
            format!("~{MAIN_SEPARATOR}{}", rest.display())
        }
        _ => path.display().to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_folder::Folder;
    use std::fs;
    use std::path::MAIN_SEPARATOR_STR;

    fn path(parts: &[&str]) -> PathBuf {
        std::iter::once(MAIN_SEPARATOR_STR)
            .chain(parts.iter().copied())
            .collect()
    }

    #[test]
    fn writes_the_home_folder_as_a_tilde() {
        let file = path(&["home", "ann", "shop", "a.uml.yaml"]);
        let home = Some(path(&["home", "ann"]));

        assert_eq!(
            in_home(&file, home),
            ["~", "shop", "a.uml.yaml"].join(MAIN_SEPARATOR_STR)
        );
    }

    #[test]
    fn keeps_a_path_outside_the_home_folder() {
        let file = path(&["home", "anna", "a.uml.yaml"]);
        let whole = file.display().to_string();

        // Also without a home folder, or with one that would be the whole disk.
        for home in [
            Some(path(&["home", "ann"])),
            Some(path(&[])),
            Some(PathBuf::new()),
            None,
        ] {
            assert_eq!(in_home(&file, home), whole);
        }
    }

    #[test]
    fn resolves_dot_and_dot_dot() {
        let folder = Folder::new("location");
        fs::create_dir(folder.0.join("shop")).unwrap();
        let file = folder.file("model.uml.yaml", "");
        let shop = folder.0.join("shop");
        let beside = shop.join("model.uml.yaml");

        // As text: paths that differ by an inner `.` alone are equal as `PathBuf`s.
        assert_eq!(
            resolved(&shop.join("./model.uml.yaml")).as_os_str(),
            beside.as_os_str()
        );
        // The folder above may be written another way than it was asked for, as behind a link.
        let above = resolved(&shop.join("../model.uml.yaml"));
        assert!(!above.components().any(|part| part == Component::ParentDir));
        assert_eq!(above.canonicalize().unwrap(), file.canonicalize().unwrap());
        assert_eq!(above.parent().unwrap().file_name(), folder.0.file_name());
    }
}
