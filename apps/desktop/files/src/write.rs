//! Writing replaces a file only after the new content is complete: it goes into a new file beside
//! the old one, which then takes its place in one step.

use std::fs::{self, File, OpenOptions};
use std::io::{self, Write as _};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};

use crate::error::name_of;
use crate::read::{stamp, stamp_of_written};
use crate::{Code, Error};

/// What the file has to be like to be replaced.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Expect<'a> {
    /// The user chose it in a save dialog, which asks before an existing file is replaced.
    Anything,
    /// It is there, whatever is in it. A removed file is not created again.
    Present,
    /// It still has this stamp.
    Stamp(&'a str),
}

/// Writes `content` and returns the stamp of the new file. A symbolic link stays one: the file it
/// points to is replaced. The permissions of the file are kept, and a file without the permission to
/// write is refused.
pub fn write(path: &Path, content: &[u8], expect: Expect) -> Result<String, Error> {
    let written = replace(path, expect, |file| file.write_all(content))?;
    Ok(stamp_of_written(content, &written))
}

/// A diagram is YAML and is never written into a JSON file (ADR 0005).
pub fn refuse_json(path: &Path) -> Result<(), Error> {
    let json = path
        .extension()
        .is_some_and(|ending| ending.eq_ignore_ascii_case("json"));
    if !json {
        return Ok(());
    }
    let name = name_of(path);
    let lower = name.to_ascii_lowercase();
    let kind = if lower.ends_with(".er.json") {
        "er"
    } else if lower.ends_with(".c4.json") {
        "c4"
    } else if lower.ends_with(".dfd.json") {
        "dfd"
    } else if lower.ends_with(".flow.json") {
        "flow"
    } else if lower.ends_with(".mindmap.json") {
        "mindmap"
    } else {
        "uml"
    };
    Err(Error::new(
        Code::Other,
        format!("{name} is a JSON file; save as *.{kind}.yaml."),
    ))
}

/// Where an exported file of this name goes inside the folder the user chose: a plain name, never a
/// way out of the folder.
pub fn export_path(folder: &Path, name: &str) -> Result<PathBuf, Error> {
    let mut parts = Path::new(name).components();
    let plain = matches!(
        (parts.next(), parts.next()),
        (Some(Component::Normal(part)), None) if part == name
    );
    if !plain || name.contains(['/', '\\']) {
        return Err(Error::new(
            Code::Denied,
            format!("\"{name}\" is no file name."),
        ));
    }
    Ok(folder.join(name))
}

fn replace(
    path: &Path,
    expect: Expect,
    fill: impl FnOnce(&mut File) -> io::Result<()>,
) -> Result<fs::Metadata, Error> {
    let target = follow(path).map_err(|error| Error::io(path, &error))?;
    let failed = |error: io::Error| Error::io(path, &error);

    let old = match fs::metadata(&target) {
        Ok(old) => Some(old),
        Err(error) if error.kind() == io::ErrorKind::NotFound => None,
        Err(error) => return Err(failed(error)),
    };
    if let Some(old) = &old {
        if !old.is_file() {
            return Err(Error::new(
                Code::Other,
                format!("{} is not a file.", name_of(path)),
            ));
        }
        // Renaming over it would succeed although the file may not be written.
        if protected(&target, old).map_err(failed)? {
            return Err(Error::new(
                Code::Denied,
                format!("{} is write-protected.", name_of(path)),
            ));
        }
    }

    let (temporary, mut file) = create_beside(&target, old.is_some()).map_err(failed)?;
    let result = (|| {
        fill(&mut file).map_err(failed)?;
        if let Some(old) = &old {
            keep(&file, old).map_err(failed)?;
        }
        file.sync_all().map_err(failed)?;
        drop(file);
        // Asked before the rename, after which another program may have changed the file.
        let written = fs::metadata(&temporary).map_err(failed)?;
        // Checked right before the file is replaced.
        check(path, &target, expect)?;
        fs::rename(&temporary, &target).map_err(failed)?;
        Ok(written)
    })();
    match result {
        Ok(_) => sync_folder(&target),
        Err(_) => {
            // The old file is untouched; a leftover must not stay beside it.
            let _ = fs::remove_file(&temporary);
        }
    }
    result
}

/// Whether this regular file is not to be written: it has no write permission at all, or the system
/// refuses this user to open it for writing, as for a file of another owner. Nothing in it changes.
pub(crate) fn protected(file: &Path, found: &fs::Metadata) -> io::Result<bool> {
    // Root may open such a file, which still has to be refused.
    if found.permissions().readonly() {
        return Ok(true);
    }
    match OpenOptions::new().write(true).open(file) {
        Ok(_) => Ok(false),
        Err(error) => match error.kind() {
            io::ErrorKind::PermissionDenied | io::ErrorKind::ReadOnlyFilesystem => Ok(true),
            _ => Err(error),
        },
    }
}

fn check(path: &Path, target: &Path, expect: Expect) -> Result<(), Error> {
    let expected = match expect {
        Expect::Anything => return Ok(()),
        Expect::Present => None,
        Expect::Stamp(expected) => Some(expected),
    };
    let name = name_of(path);
    match (stamp(target)?, expected) {
        (None, _) => Err(Error::new(
            Code::NotFound,
            format!("{name} no longer exists."),
        )),
        (Some(current), Some(expected)) if current != expected => Err(Error::new(
            Code::ChangedOnDisk,
            format!("{name} changed on disk."),
        )),
        _ => Ok(()),
    }
}

/// The file a chain of symbolic links ends at; it need not exist.
fn follow(path: &Path) -> io::Result<PathBuf> {
    let mut current = path.to_path_buf();
    // The limit of Linux, so that a loop ends.
    for _ in 0..40 {
        match fs::symlink_metadata(&current) {
            Ok(found) if found.file_type().is_symlink() => {
                let target = fs::read_link(&current)?;
                // A relative target starts where the link is; an absolute one replaces all.
                current = current.parent().unwrap_or(Path::new("")).join(target);
            }
            Ok(_) => return Ok(current),
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(current),
            Err(error) => return Err(error),
        }
    }
    Err(io::Error::other("too many symbolic links"))
}

/// A new, hidden file in the folder of `target`, as renaming works only within one file system.
fn create_beside(target: &Path, replaces: bool) -> io::Result<(PathBuf, File)> {
    static NEXT: AtomicU32 = AtomicU32::new(0);
    let folder = target.parent().unwrap_or(Path::new(""));
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    if replaces {
        use std::os::unix::fs::OpenOptionsExt;
        // Nobody else reads it before it has the permissions of the old file.
        options.mode(0o600);
    }
    #[cfg(not(unix))]
    let _ = replaces;
    loop {
        let number = NEXT.fetch_add(1, Ordering::Relaxed);
        let path = folder.join(format!(".cartouche-{}-{number}.tmp", std::process::id()));
        match options.open(&path) {
            Ok(file) => return Ok((path, file)),
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {}
            Err(error) => return Err(error),
        }
    }
}

/// The owner as far as the system lets us, and the permissions.
fn keep(file: &File, old: &fs::Metadata) -> io::Result<()> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::{MetadataExt, fchown};
        // Only root may give a file away; the group often can be kept.
        if fchown(file, Some(old.uid()), Some(old.gid())).is_err() {
            let _ = fchown(file, None, Some(old.gid()));
        }
    }
    file.set_permissions(old.permissions())
}

/// So that the new name of the file survives a loss of power. Not every system can do this, and the
/// file is replaced by now, so a failure is no failed write.
fn sync_folder(target: &Path) {
    #[cfg(unix)]
    if let Some(folder) = target.parent() {
        let _ = File::open(folder).and_then(|folder| folder.sync_all());
    }
    #[cfg(not(unix))]
    let _ = target;
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::read;
    use crate::test_folder::Folder;

    fn text(path: &Path) -> String {
        fs::read_to_string(path).unwrap()
    }

    #[test]
    fn creates_and_replaces_a_file_and_leaves_nothing_beside_it() {
        let folder = Folder::new("replace");
        let path = folder.0.join("a.uml.yaml");

        let first = write(&path, b"one", Expect::Anything).unwrap();
        assert_eq!(read(&path).unwrap().stamp, first);
        write(&path, b"two", Expect::Stamp(&first)).unwrap();

        assert_eq!(text(&path), "two");
        assert_eq!(folder.names(), ["a.uml.yaml"]);
    }

    #[test]
    fn opens_and_saves_a_state_diagram_as_it_is() {
        let content = include_str!("../../../../testdata/state-diagram/order.uml.yaml");
        let folder = Folder::new("state");
        let path = folder.file("order.uml.yaml", content);

        let opened = read(&path).unwrap();
        assert_eq!(opened.content, content);
        let changed = opened.content.replace("name: Order", "name: Purchase");
        write(&path, changed.as_bytes(), Expect::Stamp(&opened.stamp)).unwrap();

        assert_eq!(read(&path).unwrap().content, changed);
    }

    #[test]
    fn opens_and_saves_an_activity_diagram_as_it_is() {
        let content = include_str!("../../../../testdata/activity-diagram/order.uml.yaml");
        let folder = Folder::new("activity");
        let path = folder.file("order.uml.yaml", content);

        let opened = read(&path).unwrap();
        assert_eq!(opened.content, content);
        let changed = opened
            .content
            .replace("name: Handle order", "name: Handle purchase");
        write(&path, changed.as_bytes(), Expect::Stamp(&opened.stamp)).unwrap();

        assert_eq!(read(&path).unwrap().content, changed);
    }

    #[test]
    fn opens_and_saves_a_component_diagram_as_it_is() {
        let content = include_str!("../../../../testdata/component-diagram/shop.uml.yaml");
        let folder = Folder::new("component");
        let path = folder.file("shop.uml.yaml", content);

        let opened = read(&path).unwrap();
        assert_eq!(opened.content, content);
        let changed = opened
            .content
            .replace("name: Order store", "name: Purchase store");
        write(&path, changed.as_bytes(), Expect::Stamp(&opened.stamp)).unwrap();

        assert_eq!(read(&path).unwrap().content, changed);
    }

    #[test]
    fn opens_and_saves_a_use_case_diagram_as_it_is() {
        let content = include_str!("../../../../testdata/use-case-diagram/shop.uml.yaml");
        let folder = Folder::new("use-case");
        let path = folder.file("shop.uml.yaml", content);

        let opened = read(&path).unwrap();
        assert_eq!(opened.content, content);
        let changed = opened
            .content
            .replace("name: Place an order", "name: Order goods");
        assert_ne!(changed, content);
        write(&path, changed.as_bytes(), Expect::Stamp(&opened.stamp)).unwrap();

        assert_eq!(read(&path).unwrap().content, changed);
    }

    #[test]
    fn opens_and_saves_a_deployment_diagram_as_it_is() {
        let content = include_str!("../../../../testdata/deployment-diagram/shop.uml.yaml");
        let folder = Folder::new("deployment");
        let path = folder.file("shop.uml.yaml", content);

        let opened = read(&path).unwrap();
        assert_eq!(opened.content, content);
        let changed = opened
            .content
            .replace("name: Database server", "name: Data server");
        assert_ne!(changed, content);
        write(&path, changed.as_bytes(), Expect::Stamp(&opened.stamp)).unwrap();

        assert_eq!(read(&path).unwrap().content, changed);
    }

    #[test]
    fn keeps_the_old_file_when_the_content_is_not_complete() {
        let folder = Folder::new("incomplete");
        let path = folder.file("a", "old");

        let error = replace(&path, Expect::Anything, |file| {
            file.write_all(b"half")?;
            Err(io::Error::from(io::ErrorKind::StorageFull))
        })
        .unwrap_err();

        assert_eq!(error.code, Code::NoSpace);
        assert_eq!(text(&path), "old");
        assert_eq!(folder.names(), ["a"]);
    }

    #[test]
    fn keeps_the_old_file_until_the_new_one_takes_its_place() {
        let folder = Folder::new("until");
        let path = folder.file("a", "old");

        // As a crash in the middle of writing would find it.
        replace(&path, Expect::Anything, |file| {
            file.write_all(b"new")?;
            assert_eq!(text(&path), "old");
            Ok(())
        })
        .unwrap();

        assert_eq!(text(&path), "new");
    }

    #[test]
    fn does_not_replace_a_changed_or_removed_file() {
        let folder = Folder::new("changed");
        let path = folder.file("a", "one");
        let stamp = read(&path).unwrap().stamp;
        fs::write(&path, "theirs").unwrap();

        let error = write(&path, b"mine", Expect::Stamp(&stamp)).unwrap_err();
        assert_eq!(error.code, Code::ChangedOnDisk);
        assert_eq!(text(&path), "theirs");
        assert_eq!(folder.names(), ["a"]);

        write(&path, b"mine", Expect::Present).unwrap();
        fs::remove_file(&path).unwrap();
        for expect in [Expect::Present, Expect::Stamp(&stamp)] {
            assert_eq!(write(&path, b"x", expect).unwrap_err().code, Code::NotFound);
        }
        assert!(folder.names().is_empty());
    }

    #[cfg(unix)]
    #[test]
    fn keeps_the_permissions() {
        use std::os::unix::fs::PermissionsExt;
        let folder = Folder::new("permissions");
        let path = folder.file("a", "old");
        fs::set_permissions(&path, fs::Permissions::from_mode(0o640)).unwrap();

        write(&path, b"new", Expect::Anything).unwrap();

        assert_eq!(
            fs::metadata(&path).unwrap().permissions().mode() & 0o7777,
            0o640
        );
    }

    #[test]
    fn refuses_a_write_protected_file() {
        let folder = Folder::new("protected");
        let path = folder.file("a", "old");
        let mut permissions = fs::metadata(&path).unwrap().permissions();
        permissions.set_readonly(true);
        fs::set_permissions(&path, permissions).unwrap();

        assert!(read(&path).unwrap().read_only);
        let error = write(&path, b"new", Expect::Anything).unwrap_err();

        assert_eq!(error.code, Code::Denied);
        assert_eq!(text(&path), "old");
        assert_eq!(folder.names(), ["a"]);
    }

    #[cfg(unix)]
    #[test]
    fn refuses_a_file_this_user_may_not_write() {
        use std::os::unix::fs::PermissionsExt;
        let folder = Folder::new("forbidden");
        let path = folder.file("a", "old");
        // Others may write it, its owner may not: as with a file of another owner, which only
        // root could set up here.
        fs::set_permissions(&path, fs::Permissions::from_mode(0o446)).unwrap();
        assert!(!fs::metadata(&path).unwrap().permissions().readonly());
        if OpenOptions::new().write(true).open(&path).is_ok() {
            eprintln!("skipped: this user may write every file");
            return;
        }

        let document = read(&path).unwrap();
        assert!(document.read_only);
        for expect in [Expect::Anything, Expect::Stamp(&document.stamp)] {
            assert_eq!(write(&path, b"new", expect).unwrap_err().code, Code::Denied);
        }

        assert_eq!(text(&path), "old");
        assert_eq!(folder.names(), ["a"]);
    }

    #[cfg(unix)]
    #[test]
    fn follows_symbolic_links_instead_of_replacing_them() {
        use std::os::unix::fs::symlink;
        let folder = Folder::new("links");
        fs::create_dir(folder.0.join("sub")).unwrap();
        let target = folder.file("sub/target", "old");
        symlink("sub/target", folder.0.join("inner")).unwrap();
        let link = folder.0.join("outer");
        symlink(folder.0.join("inner"), &link).unwrap();

        write(&link, b"new", Expect::Anything).unwrap();

        assert!(fs::symlink_metadata(&link).unwrap().is_symlink());
        assert!(
            fs::symlink_metadata(folder.0.join("inner"))
                .unwrap()
                .is_symlink()
        );
        assert_eq!(text(&target), "new");

        // A link to a file that is not there yet creates that file.
        let dangling = folder.0.join("dangling");
        symlink("sub/later", &dangling).unwrap();
        write(&dangling, b"later", Expect::Anything).unwrap();
        assert!(fs::symlink_metadata(&dangling).unwrap().is_symlink());
        assert_eq!(text(&folder.0.join("sub/later")), "later");
    }

    #[cfg(unix)]
    #[test]
    fn gives_up_on_a_loop_of_links() {
        let folder = Folder::new("loop");
        std::os::unix::fs::symlink("a", folder.0.join("a")).unwrap();

        let error = write(&folder.0.join("a"), b"x", Expect::Anything).unwrap_err();

        assert_eq!(error.code, Code::Other);
    }

    #[test]
    fn reads_only_utf_8_files() {
        let folder = Folder::new("reads");
        let path = folder.file("a", "\u{feff}one");
        assert_eq!(read(&path).unwrap().content, "one");
        assert_eq!(read(&path).unwrap().name, "a");

        fs::write(&path, [0xff, 0xfe]).unwrap();
        assert_eq!(read(&path).unwrap_err().code, Code::Other);
        assert_eq!(read(&folder.0).unwrap_err().code, Code::Other);
        assert_eq!(read(&folder.0.join("b")).unwrap_err().code, Code::NotFound);
        assert_eq!(stamp(&folder.0.join("b")).unwrap(), None);
    }

    #[test]
    fn exports_only_into_the_chosen_folder() {
        let folder = Path::new("/out");
        assert_eq!(export_path(folder, "a.svg").unwrap(), folder.join("a.svg"));
        for name in ["", ".", "..", "../a", "a/b", "a\\b", "/etc/passwd", "a/"] {
            assert_eq!(
                export_path(folder, name).unwrap_err().code,
                Code::Denied,
                "{name}"
            );
        }
    }

    #[test]
    fn saves_no_diagram_into_json() {
        assert!(refuse_json(Path::new("a.uml.yaml")).is_ok());
        assert!(refuse_json(Path::new("a.uml.JSON")).is_err());
        assert!(refuse_json(Path::new("a.er.yaml")).is_ok());
        for (name, yaml) in [
            ("a.uml.json", "*.uml.yaml"),
            ("a.ER.json", "*.er.yaml"),
            ("a.c4.json", "*.c4.yaml"),
            ("a.dfd.json", "*.dfd.yaml"),
            ("a.mindmap.json", "*.mindmap.yaml"),
            ("a.flow.json", "*.flow.yaml"),
        ] {
            let error = refuse_json(Path::new(name)).unwrap_err();
            assert!(error.message.contains(yaml), "{}", error.message);
        }
    }
}
