use std::path::{MAIN_SEPARATOR, Path, PathBuf};

/// Where a file is, as the editor shows it: its path, with the home folder as `~`. For display only:
/// nothing is ever opened by it.
pub fn location(path: &Path) -> String {
    in_home(path, std::env::home_dir())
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
}
