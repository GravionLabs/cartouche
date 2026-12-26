//! The only way of the web part to the disk. A command names a file by the number it got when the
//! user chose the file; a path comes only from a dialog of the system, a drop or the command line.

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::Ordering;

use cartouche_files::{Code, Error, Expect, Grants, Id, Recent, Session, Tab};
use serde::{Deserialize, Serialize};
use tauri::image::Image;
use tauri::ipc::Channel;
use tauri::{AppHandle, State, WebviewWindow};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_dialog::{
    DialogExt, FileDialogBuilder, FilePath, MessageDialogButtons, MessageDialogKind,
};

use crate::close::Unsaved;
use crate::menu::{Item, MenuClicks};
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
    /// For display only; no command takes it.
    location: String,
}

#[derive(Serialize)]
pub struct Saved {
    id: Id,
    name: String,
    stamp: String,
    /// For display only; no command takes it.
    location: String,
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
type Recents<'a> = State<'a, Mutex<Recent>>;
type Sessions<'a> = State<'a, Mutex<Session>>;

#[derive(Serialize, Deserialize)]
pub struct SessionTab {
    token: String,
    draft: Option<String>,
}

#[derive(Serialize)]
pub struct StoredTab {
    token: String,
    name: String,
    draft: Option<String>,
}

#[derive(Serialize)]
pub struct StoredSession {
    files: Vec<StoredTab>,
    active: Option<String>,
}

#[derive(Serialize)]
pub struct RecentEntry {
    id: String,
    name: String,
}

/// A list that cannot be written is no reason to fail what the user asked for.
fn remember(recent: &Recents, path: &Path) {
    if let Err(error) = recent.lock().unwrap().add(path) {
        eprintln!("The list of recent files was not written: {error}");
    }
}

fn path_of(grants: &Granted, id: Id) -> Result<PathBuf, Failure> {
    Ok(grants.lock().unwrap().path(id)?.to_path_buf())
}

fn open(grants: &Granted, path: PathBuf) -> Result<Opened, Failure> {
    let document = cartouche_files::read(&path)?;
    let location = cartouche_files::location(&path);
    let id = grants.lock().unwrap().grant(path);
    Ok(Opened {
        id,
        name: document.name,
        content: document.content,
        stamp: document.stamp,
        read_only: document.read_only,
        location,
    })
}

/// Reads a file the user asked for; one that cannot be read does not stop the others.
fn requested(grants: &Granted, recent: &Recents, path: PathBuf) -> Requested {
    match open(grants, path.clone()) {
        Ok(opened) => {
            remember(recent, &path);
            Requested::Opened(opened)
        }
        Err(failure) => Requested::Failed(failure),
    }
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
    recent: Recents<'_>,
    filters: Vec<Filter>,
    multiple: bool,
) -> Result<Option<Vec<Requested>>, Failure> {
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
        let path = path.into_path().map_err(other)?;
        opened.push(requested(&grants, &recent, path));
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
        location: cartouche_files::location(&path),
    })
}

#[tauri::command]
pub async fn save_file_as(
    window: WebviewWindow,
    grants: Granted<'_>,
    recent: Recents<'_>,
    suggested_name: String,
    content: String,
) -> Result<Option<Saved>, Failure> {
    let Some(path) = save_dialog(&window, &suggested_name)? else {
        return Ok(None);
    };
    cartouche_files::refuse_json(&path)?;
    let stamp = cartouche_files::write(&path, content.as_bytes(), Expect::Anything)?;
    let name = name_of(&path);
    remember(&recent, &path);
    let location = cartouche_files::location(&path);
    let id = grants.lock().unwrap().grant(path);
    Ok(Some(Saved {
        id,
        name,
        stamp,
        location,
    }))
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
    recent: Recents<'_>,
) -> Result<Vec<Requested>, Failure> {
    Ok(requests
        .take()
        .into_iter()
        .map(|path| requested(&grants, &recent, path))
        .collect())
}

#[tauri::command]
pub fn recent_files(recent: Recents) -> Vec<RecentEntry> {
    let entries = recent.lock().unwrap().entries();
    entries
        .into_iter()
        .map(|(id, name)| RecentEntry { id, name })
        .collect()
}

/// A file of the list, which holds only what the user chose before. One that is gone is taken off.
#[tauri::command]
pub async fn open_recent(
    grants: Granted<'_>,
    recent: Recents<'_>,
    id: String,
) -> Result<Opened, Failure> {
    let path = recent.lock().unwrap().path(&id)?;
    match open(&grants, path.clone()) {
        Ok(opened) => {
            remember(&recent, &path);
            Ok(opened)
        }
        Err(failure) => {
            if failure.code == Code::NotFound.as_str()
                && let Err(error) = recent.lock().unwrap().remove(&path)
            {
                eprintln!("The list of recent files was not written: {error}");
            }
            Err(failure)
        }
    }
}

/// The token that names this file in a later run too; only a file the user chose has a number.
#[tauri::command]
pub fn session_token(grants: Granted, session: Sessions, id: Id) -> Result<String, Failure> {
    let path = path_of(&grants, id)?;
    Ok(session.lock().unwrap().token(&path))
}

#[tauri::command]
pub fn read_session(session: Sessions) -> StoredSession {
    let (tabs, active) = session.lock().unwrap().stored();
    let files = tabs
        .into_iter()
        .map(|(token, name, draft)| StoredTab { token, name, draft })
        .collect();
    StoredSession { files, active }
}

// `async`, as it writes to the disk.
#[tauri::command]
pub async fn write_session(
    session: Sessions<'_>,
    files: Vec<SessionTab>,
    active: Option<String>,
) -> Result<(), Failure> {
    let tabs: Vec<Tab> = files
        .into_iter()
        .map(|SessionTab { token, draft }| Tab { token, draft })
        .collect();
    Ok(session.lock().unwrap().write(&tabs, active.as_deref())?)
}

/// A file of the session, which holds only what the user chose before.
#[tauri::command]
pub async fn open_session_file(
    grants: Granted<'_>,
    session: Sessions<'_>,
    token: String,
) -> Result<Opened, Failure> {
    let path = session.lock().unwrap().path(&token)?;
    open(&grants, path)
}

#[tauri::command]
pub fn watch_menu(clicks: State<MenuClicks>, listener: Channel<String>) {
    clicks.listen(listener);
}

#[tauri::command]
pub fn set_menu(app: AppHandle, items: Vec<Item>) -> Result<(), Failure> {
    crate::menu::show(&app, items).map_err(other)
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

/// The document shown, in the title of the window.
#[tauri::command]
pub fn set_title(window: WebviewWindow, title: String) -> Result<(), Failure> {
    window.set_title(&title).map_err(other)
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

/// The version of the app, for the status bar.
#[tauri::command]
pub fn app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}
