//! The files of the desktop app. The web part never names a path: it names a file the user chose by
//! the number [`Grants`] gave it, so that there is nothing to refuse but an unknown number.

mod error;
mod grants;
mod read;
mod write;

pub use error::{Code, Error};
pub use grants::{Grants, Id};
pub use read::{Document, read, stamp};
pub use write::{Expect, export_path, refuse_json, write};
