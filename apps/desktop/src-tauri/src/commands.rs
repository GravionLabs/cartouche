//! The only way of the web part to the disk. A command names a file by the number it got when the
//! user chose the file; a path comes only from a dialog of the system, a drop or the command line.

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::Ordering;

use cartouche_files::{Code, Error, Expect, Grants, Id};
use serde::{Deserialize, Serialize};
use tauri::image::Image;
use tauri::ipc::Channel;
use tauri::{State, WebviewWindow};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_dialog::{
    DialogExt, FileDialogBuilder, FilePath, MessageDialogButtons, MessageDialogKind,
};

use crate::close::Unsaved;
use crate::requests::Requests;

/// `HostError` as the web part gets it.
#[derive(Serialize)]
pub struct Failure {
    code: &'static str,
    message: String,
}

impl From<Error> for Failure {
    fn from(error: Error) -> Self {
        Failure {
            code: error.code.as_str(),
            message: error.message,
        }
    }
}

fn other(error: impl std::fmt::Display) -> Failure {
    Error::new(Code::Other, error.to_string()).into()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Opened {
    id: Id,
    name: String,
    content: String,
    stamp: String,
    read_only: bool,
}

#[derive(Serialize)]
pub struct Saved {
    id: Id,
    name: String,
    stamp: String,
}

/// A file that was asked for, or why it could not be read.
#[derive(Serialize)]
#[serde(untagged)]
pub enum Requested {
    Opened(Opened),
    Failed(Failure),
}

#[derive(Deserialize)]
pub struct Filter {
    description: String,
    patterns: Vec<String>,
}

#[derive(Deserialize)]
pub struct Output {
    name: String,
    content: Vec<u8>,
}

type Granted<'a> = State<'a, Mutex<Grants>>;

fn path_of(grants: &Granted, id: Id) -> Result<PathBuf, Failure> {
    Ok(grants.lock().unwrap().path(id)?.to_path_buf())
}

fn open(grants: &Granted, path: PathBuf) -> Result<Opened, Failure> {
    let document = cartouche_files::read(&path)?;
    let id = grants.lock().unwrap().grant(path);
    Ok(Opened {
        id,
        name: document.name,
        content: document.content,
        stamp: document.stamp,
        read_only: document.read_only,
    })
}

/// What a dialog filters by: `*.uml.yaml` → `uml.yaml`; macOS knows only the last part.
fn extension(pattern: &str) -> &str {
    let ending = pattern.trim_start_matches(['*', '.']);
    if cfg!(target_os = "macos") {
        ending.rsplit('.').next().unwrap_or(ending)
    } else {
        ending
    }
}

fn dialog(window: &WebviewWindow) -> FileDialogBuilder<tauri::Wry> {
    window.dialog().file().set_parent(window)
}

/// A save dialog that suggests `name` and offers its ending.
fn save_dialog(window: &WebviewWindow, name: &str) -> Result<Option<PathBuf>, Failure> {
    let mut builder = dialog(window).set_file_name(name);
    let ending = match name.strip_suffix(".yaml") {
        Some(stem) => stem.rfind('.').map(|at| &name[at..]),
        None => name.rfind('.').map(|at| &name[at..]),
    };
    if let Some(ending) = ending {
        builder = builder.add_filter(format!("*{ending}"), &[extension(ending)]);
    }
    chosen(builder.blocking_save_file())
}

fn chosen(path: Option<FilePath>) -> Result<Option<PathBuf>, Failure> {
    path.map(|path| path.into_path().map_err(other)).transpose()
}

// The commands that open a dialog are `async`, so that they do not run on the thread of the window.

#[tauri::command]
pub async fn open_files(
    window: WebviewWindow,
    grants: Granted<'_>,
    filters: Vec<Filter>,
    multiple: bool,
) -> Result<Option<Vec<Opened>>, Failure> {
    let mut builder = dialog(&window);
    for filter in &filters {
        let extensions: Vec<&str> = filter.patterns.iter().map(|p| extension(p)).collect();
        builder = builder.add_filter(&filter.description, &extensions);
    }
    let picked = if multiple {
        builder.blocking_pick_files()
    } else {
        builder.blocking_pick_file().map(|path| vec![path])
    };
    let Some(picked) = picked else {
        return Ok(None);
    };
    let mut opened = Vec::new();
    for path in picked {
        opened.push(open(&grants, path.into_path().map_err(other)?)?);
    }
    Ok(Some(opened))
}

/// A file the user chose before, as it is now.
#[tauri::command]
pub async fn read_file(grants: Granted<'_>, id: Id) -> Result<Opened, Failure> {
    let path = path_of(&grants, id)?;
    open(&grants, path)
}

#[tauri::command]
pub async fn save_file(
    grants: Granted<'_>,
    id: Id,
    content: String,
    expected: Option<String>,
) -> Result<Saved, Failure> {
    let path = path_of(&grants, id)?;
    let expect = expected.as_deref().map_or(Expect::Present, Expect::Stamp);
    let stamp = cartouche_files::write(&path, content.as_bytes(), expect)?;
    Ok(Saved {
        id,
        name: name_of(&path),
        stamp,
    })
}

#[tauri::command]
pub async fn save_file_as(
    window: WebviewWindow,
    grants: Granted<'_>,
    suggested_name: String,
    content: String,
) -> Result<Option<Saved>, Failure> {
    let Some(path) = save_dialog(&window, &suggested_name)? else {
        return Ok(None);
    };
    cartouche_files::refuse_json(&path)?;
    let stamp = cartouche_files::write(&path, content.as_bytes(), Expect::Anything)?;
    let name = name_of(&path);
    let id = grants.lock().unwrap().grant(path);
    Ok(Some(Saved { id, name, stamp }))
}

/// One file goes where the save dialog says; several go into a folder, where nothing is replaced
/// without a question.
#[tauri::command]
pub async fn export_files(window: WebviewWindow, files: Vec<Output>) -> Result<bool, Failure> {
    if let [file] = files.as_slice() {
        let Some(path) = save_dialog(&window, &file.name)? else {
            return Ok(false);
        };
        cartouche_files::write(&path, &file.content, Expect::Anything)?;
        return Ok(true);
    }
    if files.is_empty() {
        return Ok(true);
    }
    let Some(folder) = chosen(dialog(&window).blocking_pick_folder())? else {
        return Ok(false);
    };
    let targets = files
        .iter()
        .map(|file| cartouche_files::export_path(&folder, &file.name))
        .collect::<Result<Vec<_>, _>>()?;
    let existing: Vec<_> = targets
        .iter()
        .filter(|path| path.symlink_metadata().is_ok())
        .map(|path| name_of(path))
        .collect();
    if !existing.is_empty() {
        let replace = window
            .dialog()
            .message(format!("Replace {}?", existing.join(", ")))
            .title("Files exist already")
            .kind(MessageDialogKind::Warning)
            .buttons(MessageDialogButtons::OkCancelCustom(
                "Replace".into(),
                "Cancel".into(),
            ))
            .parent(&window)
            .blocking_show();
        if !replace {
            return Ok(false);
        }
    }
    for (file, path) in files.iter().zip(targets) {
        cartouche_files::write(&path, &file.content, Expect::Anything)?;
    }
    Ok(true)
}

#[tauri::command]
pub async fn file_stamp(grants: Granted<'_>, id: Id) -> Result<Option<String>, Failure> {
    Ok(cartouche_files::stamp(&path_of(&grants, id)?)?)
}

#[tauri::command]
pub fn watch_open_requests(requests: State<Requests>, listener: Channel<()>) {
    requests.listen(listener);
}

#[tauri::command]
pub async fn take_open_requests(
    requests: State<'_, Requests>,
    grants: Granted<'_>,
) -> Result<Vec<Requested>, Failure> {
    Ok(requests
        .take()
        .into_iter()
        .map(|path| match open(&grants, path) {
            Ok(opened) => Requested::Opened(opened),
            Err(failure) => Requested::Failed(failure),
        })
        .collect())
}

#[tauri::command]
pub fn copy_text(window: WebviewWindow, text: String) -> Result<(), Failure> {
    window.clipboard().write_text(text).map_err(other)
}

#[tauri::command]
pub fn copy_image(window: WebviewWindow, png: Vec<u8>) -> Result<(), Failure> {
    let image = Image::from_bytes(&png).map_err(other)?;
    window.clipboard().write_image(&image).map_err(other)
}

#[tauri::command]
pub fn set_unsaved(state: State<Unsaved>, unsaved: bool) {
    state.any.store(unsaved, Ordering::SeqCst);
}

fn name_of(path: &Path) -> String {
    path.file_name()
        .unwrap_or(path.as_os_str())
        .to_string_lossy()
        .into_owned()
}
