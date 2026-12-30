//! The files of the desktop app. The web part names a file the user chose by the number [`Grants`]
//! gave it, or the folder the user chose and what a listing holds of it, so that there is nothing to
//! refuse but an unknown number. The one path it passes on is that of a reference in a document,
//! which [`linked`] holds to the folder of that document or the opened one.

#[cfg(test)]
mod dev_profile;
mod edit;
mod error;
mod folder;
mod grants;
mod linked;
mod location;
mod menu;
mod read;
mod recent;
mod requested;
mod session;
mod start_check;
mod system_trash;
#[cfg(test)]
mod test_folder;
mod window;
mod write;

pub use edit::{create, delete, rename};
pub use error::{Code, Error};
pub use folder::{Cut, Folder, LIMITS, LastFolder, Limits, Listed, Listing, list};
pub use grants::{Grants, Id};
pub use linked::{Linked, linked};
pub use location::location;
pub use menu::{Command, Entry, Menu, Native, QUIT, accelerator, menu_bar};
pub use read::{Document, read, stamp};
pub use recent::{LIMIT, Recent};
pub use requested::requested_paths;
pub use session::{Session, Tab};
pub use start_check::report_shown;
pub use system_trash::to_trash;
pub use window::{Area, Geometry};
pub use write::{Expect, export_path, refuse_json, write};
