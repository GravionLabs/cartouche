use std::collections::hash_map::DefaultHasher;
use std::fs::{self, File};
use std::hash::{Hash, Hasher};
use std::io::{self, Read};
use std::path::Path;

use crate::error::name_of;
use crate::write::protected;
use crate::{Code, Error};

/// The largest file that is read, in bytes: `YAML_LIMITS.maxBytes` of `packages/format`, which
/// would refuse a longer text only after all of it is in memory.
const MAX_BYTES: u64 = 5_000_000;

/// A text file as it was read.
#[derive(Debug, PartialEq, Eq)]
pub struct Document {
    pub name: String,
    /// Without a byte order mark.
    pub content: String,
    /// Tells this state of the file from another one.
    pub stamp: String,
    pub read_only: bool,
}

/// Reads a diagram. A file that is not UTF-8 is refused rather than read with losses, which a save
/// would then write back, and one larger than [`MAX_BYTES`] is refused from its size.
pub fn read(path: &Path) -> Result<Document, Error> {
    document(path, bytes(path))
}

/// As [`read`], from a file that is open already: what `path` leads to by now is not read.
pub(crate) fn read_open(path: &Path, file: File) -> Result<Document, Error> {
    document(
        path,
        file.metadata()
            .and_then(|found| content(&found, || Ok(file))),
    )
}

fn document(path: &Path, bytes: io::Result<Option<Vec<u8>>>) -> Result<Document, Error> {
    let bytes = bytes
        .map_err(|error| Error::io(path, &error))?
        .ok_or_else(|| {
            Error::new(
                Code::Other,
                format!(
                    "{}: the file is larger than {} MB, the largest that Cartouche reads.",
                    name_of(path),
                    MAX_BYTES / 1_000_000
                ),
            )
        })?;
    // A file that cannot be asked stays writable; saving it reports what is wrong.
    let read_only = fs::metadata(path)
        .and_then(|found| protected(path, &found))
        .unwrap_or(false);
    let stamp = stamp_of(&bytes);
    let mut content = String::from_utf8(bytes).map_err(|_| {
        Error::new(
            Code::Other,
            format!("{}: not a UTF-8 text file.", name_of(path)),
        )
    })?;
    if content.starts_with('\u{feff}') {
        content.remove(0);
    }
    Ok(Document {
        name: name_of(path),
        content,
        stamp,
        read_only,
    })
}

/// The stamp of the file as it is now; `None` when there is no file. A file too large to be read
/// has one of its size and time of change, so that it is still seen to change and can be replaced.
pub fn stamp(path: &Path) -> Result<Option<String>, Error> {
    let stamp = bytes(path).and_then(|bytes| match bytes {
        Some(bytes) => Ok(stamp_of(&bytes)),
        None => fs::metadata(path).map(|found| stamp_of_large(&found)),
    });
    match stamp {
        Ok(stamp) => Ok(Some(stamp)),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(Error::io(path, &error)),
    }
}

/// The content; `None` for a file larger than [`MAX_BYTES`], which is not even opened. Only regular
/// files: reading a pipe would never end.
fn bytes(path: &Path) -> io::Result<Option<Vec<u8>>> {
    content(&fs::metadata(path)?, || File::open(path))
}

fn content(
    found: &fs::Metadata,
    open: impl FnOnce() -> io::Result<File>,
) -> io::Result<Option<Vec<u8>>> {
    if !found.is_file() {
        return Err(io::Error::other("not a file"));
    }
    if found.len() > MAX_BYTES {
        return Ok(None);
    }
    at_most_max(open()?)
}

/// Stops one byte after the limit, as a file can grow after its size was asked.
fn at_most_max(source: impl Read) -> io::Result<Option<Vec<u8>>> {
    let mut bytes = Vec::new();
    source.take(MAX_BYTES + 1).read_to_end(&mut bytes)?;
    Ok((bytes.len() as u64 <= MAX_BYTES).then_some(bytes))
}

fn stamp_of_large(found: &fs::Metadata) -> String {
    let mut hasher = DefaultHasher::new();
    found.modified().ok().hash(&mut hasher);
    format!("{}-large-{:016x}", found.len(), hasher.finish())
}

/// The stamp that [`stamp`] gives a file with this content, which `found` describes.
pub(crate) fn stamp_of_written(content: &[u8], found: &fs::Metadata) -> String {
    if content.len() as u64 > MAX_BYTES {
        stamp_of_large(found)
    } else {
        stamp_of(content)
    }
}

fn stamp_of(bytes: &[u8]) -> String {
    let mut hasher = DefaultHasher::new();
    bytes.hash(&mut hasher);
    format!("{}-{:016x}", bytes.len(), hasher.finish())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_folder::Folder;
    use crate::{Expect, write};

    fn file_of(folder: &Folder, length: u64) -> std::path::PathBuf {
        let path = folder.0.join("big.uml.yaml");
        fs::write(&path, vec![b'#'; length as usize]).unwrap();
        path
    }

    /// So that the desktop app and the web view refuse the same files.
    #[test]
    fn the_limit_is_the_one_of_the_format() {
        let format = include_str!("../../../../packages/format/src/read.ts");
        let limit = format
            .lines()
            .find_map(|line| line.trim().strip_prefix("maxBytes:"))
            .expect("YAML_LIMITS.maxBytes in packages/format/src/read.ts");

        let limit = limit.trim().trim_end_matches(',').replace('_', "");

        assert_eq!(limit.parse(), Ok(MAX_BYTES));
    }

    #[test]
    fn a_file_of_exactly_the_limit_is_read() {
        let folder = Folder::new("read-at-limit");
        let path = file_of(&folder, MAX_BYTES);

        let document = read(&path).unwrap();

        assert_eq!(document.content.len() as u64, MAX_BYTES);
        assert_eq!(stamp(&path).unwrap(), Some(document.stamp));
    }

    #[test]
    fn a_file_above_the_limit_is_refused_with_a_message() {
        let folder = Folder::new("read-above-limit");
        let path = file_of(&folder, MAX_BYTES + 1);

        let error = read(&path).unwrap_err();

        assert_eq!(error.code, Code::Other);
        assert_eq!(
            error.message,
            "big.uml.yaml: the file is larger than 5 MB, the largest that Cartouche reads."
        );
    }

    /// A file that may not be opened shows that its size alone refuses it. Root may open it, and
    /// then this shows no more than the test above.
    #[cfg(unix)]
    #[test]
    fn a_file_above_the_limit_is_refused_without_opening_it() {
        use std::os::unix::fs::PermissionsExt;
        let folder = Folder::new("read-unopened");
        let path = file_of(&folder, MAX_BYTES + 1);
        fs::set_permissions(&path, fs::Permissions::from_mode(0o000)).unwrap();

        let error = read(&path).unwrap_err();

        assert_eq!(error.code, Code::Other);
        assert!(error.message.contains("larger than 5 MB"), "{error}");
    }

    #[test]
    fn a_source_that_grows_without_end_is_given_up() {
        assert_eq!(at_most_max(io::repeat(b'#')).unwrap(), None);
    }

    /// The editor saves a text of any size; the stamp it gets back has to be the one of the file,
    /// or the next save reports a change that nobody made.
    #[test]
    fn a_text_above_the_limit_is_saved_twice() {
        let folder = Folder::new("read-saved-large");
        let path = file_of(&folder, 1);
        let mut content = vec![b'#'; MAX_BYTES as usize + 1];

        let first = write(&path, &content, Expect::Present).unwrap();
        assert_eq!(stamp(&path).unwrap().as_ref(), Some(&first));
        content.push(b'#');
        let second = write(&path, &content, Expect::Stamp(&first)).unwrap();

        assert_eq!(stamp(&path).unwrap(), Some(second));
        assert_eq!(fs::read(&path).unwrap(), content);
    }

    #[test]
    fn a_file_grown_past_the_limit_is_seen_to_change_and_can_be_replaced() {
        let folder = Folder::new("read-grown");
        let path = file_of(&folder, 1);
        let small = read(&path).unwrap().stamp;
        file_of(&folder, MAX_BYTES + 1);

        let large = stamp(&path).unwrap().unwrap();
        assert_ne!(large, small);
        let refused = write(&path, b"mine", Expect::Stamp(&small)).unwrap_err();
        assert_eq!(refused.code, Code::ChangedOnDisk);

        file_of(&folder, MAX_BYTES + 2);
        assert_ne!(stamp(&path).unwrap(), Some(large));

        write(&path, b"mine", Expect::Present).unwrap();
        assert_eq!(read(&path).unwrap().content, "mine");
    }
}
