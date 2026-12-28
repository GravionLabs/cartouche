//! The trash of the system, and why it refused a file, in words the app can show as they are.

use std::path::Path;

use crate::error::name_of;

/// Fails where the file cannot go to the trash, and leaves it there then. The reason carries no path,
/// as the web part gets none but for display.
pub fn to_trash(path: &Path) -> Result<(), String> {
    #[allow(unused_mut)]
    let mut context = trash::TrashContext::default();
    // The other way asks the Finder, which needs a permission of the user.
    #[cfg(target_os = "macos")]
    {
        use trash::macos::{DeleteMethod, TrashContextExtMacos as _};
        context.set_delete_method(DeleteMethod::NsFileManager);
    }
    context.delete(path).map_err(|error| reason(path, &error))
}

/// The `Display` of [`trash::Error`] is its `Debug` form, so each variant is put into words here.
fn reason(path: &Path, error: &trash::Error) -> String {
    let name = name_of(path);
    match error {
        #[cfg(target_os = "linux")]
        trash::Error::FileSystem { source, .. } => format!("{name}: {source}"),
        trash::Error::Unknown { description } | trash::Error::Os { description, .. } => {
            described(&name, description)
        }
        _ => unexplained(&name),
    }
}

/// The reason in a description of `trash`, without the path it may name.
fn described(name: &str, description: &str) -> String {
    // macOS: the message of the system, which names the file itself.
    if let Some((_, why)) = description.split_once("`trashItemAtURL` failed: ")
        && !has_path(why)
    {
        return why.to_owned();
    }
    let mut why = description
        .strip_prefix("windows error: ")
        .unwrap_or(description);
    // Windows: the path of the item may come before the reason.
    if why.starts_with(r"\\") || why.get(1..3) == Some(r":\") {
        why = why.split_once(": ").map_or(why, |(_, rest)| rest);
    }
    if has_path(why) {
        unexplained(name)
    } else {
        format!("{name}: {why}")
    }
}

fn has_path(text: &str) -> bool {
    text.contains(['/', '\\'])
}

fn unexplained(name: &str) -> String {
    format!("{name} could not be moved to the trash.")
}

#[cfg(test)]
mod tests {
    use super::*;

    const FILE: &str = "/home/someone/diagrams/a.uml.yaml";

    fn unknown(description: &str) -> String {
        let description = description.to_owned();
        reason(Path::new(FILE), &trash::Error::Unknown { description })
    }

    #[test]
    fn gives_the_message_of_macos_without_the_path() {
        let why = "“a.uml.yaml” couldn’t be moved to the trash because you don’t have permission to access it.";
        let description = format!("While deleting '\"{FILE}\"', `trashItemAtURL` failed: {why}");

        assert_eq!(unknown(&description), why);
    }

    #[test]
    fn gives_the_reason_of_windows_without_the_path() {
        let os = |description: &str| {
            let error = trash::Error::Os {
                code: 5,
                description: description.to_owned(),
            };
            reason(Path::new(FILE), &error)
        };
        let expected = "a.uml.yaml: the item is read-only (0x80270021)";

        assert_eq!(
            os("windows error: the item is read-only (0x80270021)"),
            expected
        );
        assert_eq!(
            os(r"windows error: C:\Users\someone\a.uml.yaml: the item is read-only (0x80270021)"),
            expected
        );
        assert_eq!(
            os(r"windows error: \\server\share\a.uml.yaml: the item is read-only (0x80270021)"),
            expected
        );
    }

    #[test]
    fn says_no_more_than_that_it_failed_where_the_reason_names_a_path() {
        let plain = "a.uml.yaml could not be moved to the trash.";

        assert_eq!(
            unknown(&format!("No mount points were found in \"{FILE}\".")),
            plain
        );
        let other = trash::Error::CouldNotAccess {
            target: FILE.to_owned(),
        };
        assert_eq!(reason(Path::new(FILE), &other), plain);
        assert_eq!(reason(Path::new(FILE), &trash::Error::TargetedRoot), plain);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn gives_the_error_of_the_file_system_without_the_path() {
        let error = trash::Error::FileSystem {
            path: FILE.into(),
            source: std::io::Error::other("Read-only file system"),
        };

        assert_eq!(
            reason(Path::new(FILE), &error),
            "a.uml.yaml: Read-only file system"
        );
    }
}
