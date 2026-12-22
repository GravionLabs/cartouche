use std::collections::hash_map::DefaultHasher;
use std::fs::{self, File};
use std::hash::{Hash, Hasher};
use std::io::{self, Read};
use std::path::Path;

use crate::error::name_of;
use crate::write::protected;
use crate::{Code, Error};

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
/// would then write back.
pub fn read(path: &Path) -> Result<Document, Error> {
    let bytes = bytes(path).map_err(|error| Error::io(path, &error))?;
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

/// The stamp of the file as it is now; `None` when there is no file.
pub fn stamp(path: &Path) -> Result<Option<String>, Error> {
    match bytes(path) {
        Ok(bytes) => Ok(Some(stamp_of(&bytes))),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(Error::io(path, &error)),
    }
}

/// Only regular files: reading a pipe would never end.
fn bytes(path: &Path) -> io::Result<Vec<u8>> {
    if !fs::metadata(path)?.is_file() {
        return Err(io::Error::other("not a file"));
    }
    let mut bytes = Vec::new();
    File::open(path)?.read_to_end(&mut bytes)?;
    Ok(bytes)
}

pub(crate) fn stamp_of(bytes: &[u8]) -> String {
    let mut hasher = DefaultHasher::new();
    bytes.hash(&mut hasher);
    format!("{}-{:016x}", bytes.len(), hasher.finish())
}
