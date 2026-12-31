//! The only way of the web part to the disk. A command names a file by the number it got when the
//! user chose the file; a path comes only from a dialog of the system, a drop or the command line.
//! `open_linked` alone takes the relative path of a reference, which `cartouche_files::linked` checks.

use crate::updates;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::Ordering;
use tauri::utils::platform::bundle_type;

use cartouche_files::{
    Code, Error, Expect, Grants, Id, LIMITS, LastFolder, Listed, Recent, Session, Tab,
};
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
use crate::start_check::StartCheck;

/// The patterns of the diagrams of the app, fixed when it is built: a listing takes no other.
pub struct Patterns(pub Vec<String>);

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

/// Reads a file the user chose and gives it its number.
fn open(grants: &Granted, path: PathBuf) -> Result<Opened, Failure> {
    let document = cartouche_files::read(&path)?;
    let id = grants.lock().unwrap().grant(path.clone());
    Ok(opened(id, &path, document))
}

fn opened(id: Id, path: &Path, document: cartouche_files::Document) -> Opened {
    Opened {
        id,
        name: document.name,
        content: document.content,
        stamp: document.stamp,
        read_only: document.read_only,
        location: cartouche_files::location(path),
    }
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

/// What a dialog filters by: `*.uml.yaml` → `uml.yaml`. macOS knows only the last part, and so does
/// a pattern that ends a name, as `*compose.yaml` → `yaml`: `compose.yaml` itself has to show.
fn extension(pattern: &str) -> &str {
    let ending = pattern.trim_start_matches('*');
    match ending.strip_prefix('.') {
        Some(parts) if !cfg!(target_os = "macos") => parts,
        _ => ending.rsplit('.').next().unwrap_or(ending),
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
    // Not granted anew: a file of a folder stays bound to it.
    let path = path_of(&grants, id)?;
    Ok(opened(id, &path, cartouche_files::read(&path)?))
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

/// A file of the list, which holds only what the user chose or opened before. One that is gone is taken off.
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

/// The diagram that a reference in the open file `id` names, once the user asked for it (ADR 1017);
/// it is a recent file like any other. `path` is the text of the document.
#[tauri::command]
pub async fn open_linked(
    grants: Granted<'_>,
    recent: Recents<'_>,
    allowed: State<'_, Patterns>,
    id: Id,
    path: String,
    patterns: Vec<String>,
) -> Result<Opened, Failure> {
    let (file, folders) = {
        let grants = grants.lock().unwrap();
        (grants.path(id)?.to_path_buf(), grants.opened_folders())
    };
    let linked = cartouche_files::linked(&file, &folders, &path, &patterns, &allowed.0)?;
    let (path, document) = linked.read()?;
    let id = grants
        .lock()
        .unwrap()
        .grant_linked(linked.reach(), path.clone());
    remember(&recent, &path);
    Ok(opened(id, &path, document))
}

/// The token that names this file in a later run too. Only a file the user chose, one listed in a
/// folder the user chose, or one the user opened by a reference has a number.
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

/// A file of the session, which holds only what the user chose or opened before.
#[tauri::command]
pub async fn open_session_file(
    grants: Granted<'_>,
    session: Sessions<'_>,
    token: String,
) -> Result<Opened, Failure> {
    let path = session.lock().unwrap().path(&token)?;
    open(&grants, path)
}

#[derive(Serialize)]
pub struct Chosen {
    id: Id,
    name: String,
}

fn chosen_folder(grants: &Granted, path: PathBuf) -> Chosen {
    let name = name_of(&path);
    let id = grants.lock().unwrap().grant_folder(path);
    Chosen { id, name }
}

#[tauri::command]
pub async fn open_folder(
    window: WebviewWindow,
    grants: Granted<'_>,
    last: State<'_, LastFolder>,
) -> Result<Option<Chosen>, Failure> {
    let Some(path) = chosen(dialog(&window).blocking_pick_folder())? else {
        return Ok(None);
    };
    let path = std::fs::canonicalize(path).map_err(other)?;
    if let Err(error) = last.remember(&path) {
        eprintln!("The last folder was not written: {error}");
    }
    Ok(Some(chosen_folder(&grants, path)))
}

#[tauri::command]
pub async fn last_folder(
    grants: Granted<'_>,
    last: State<'_, LastFolder>,
) -> Result<Option<Chosen>, Failure> {
    Ok(last.recall().map(|path| chosen_folder(&grants, path)))
}

#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Entry {
    Folder {
        id: Id,
        name: String,
        entries: Vec<Entry>,
        unreadable: bool,
    },
    File {
        id: Id,
        name: String,
    },
}

impl From<Listed> for Entry {
    fn from(listed: Listed) -> Self {
        match listed {
            Listed::Folder {
                id,
                name,
                entries,
                unreadable,
            } => Entry::Folder {
                id,
                name,
                entries: entries.into_iter().map(Entry::from).collect(),
                unreadable,
            },
            Listed::File { id, name } => Entry::File { id, name },
        }
    }
}

#[derive(Serialize)]
pub struct Cut {
    #[serde(skip_serializing_if = "Option::is_none")]
    depth: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    entries: Option<usize>,
}

#[derive(Serialize)]
pub struct Listing {
    root: Entry,
    #[serde(skip_serializing_if = "Option::is_none")]
    cut: Option<Cut>,
}

/// Walked beside the tasks of the app, without holding the numbers.
#[tauri::command]
pub async fn list_folder(
    grants: Granted<'_>,
    allowed: State<'_, Patterns>,
    id: Id,
    patterns: Vec<String>,
) -> Result<Listing, Failure> {
    let (path, root) = {
        let grants = grants.lock().unwrap();
        let (path, root) = grants.folder(id)?;
        (path.to_path_buf(), root.to_path_buf())
    };
    let level = path
        .strip_prefix(&root)
        .map_or(0, |below| below.components().count());
    let allowed = allowed.0.clone();
    let listing = tauri::async_runtime::spawn_blocking(move || {
        cartouche_files::list(&path, level, &patterns, &allowed, LIMITS)
    })
    .await
    .map_err(other)??;
    let cut = listing.cut;
    Ok(Listing {
        root: listing
            .root
            .number(&mut grants.lock().unwrap(), &root)
            .into(),
        cut: (cut != Default::default()).then_some(Cut {
            depth: cut.depth,
            entries: cut.entries,
        }),
    })
}

/// A file of a listing; it is a recent file like any other.
#[tauri::command]
pub async fn open_entry(
    grants: Granted<'_>,
    recent: Recents<'_>,
    id: Id,
) -> Result<Opened, Failure> {
    let path = path_of(&grants, id)?;
    let document = cartouche_files::read(&path)?;
    remember(&recent, &path);
    Ok(opened(id, &path, document))
}

/// An empty diagram in a folder of a listing; it is a recent file like any other. No file is
/// replaced.
#[tauri::command]
pub async fn create_file(
    grants: Granted<'_>,
    recent: Recents<'_>,
    allowed: State<'_, Patterns>,
    id: Id,
    name: String,
    content: String,
    patterns: Vec<String>,
) -> Result<Opened, Failure> {
    let (path, id) = {
        let mut grants = grants.lock().unwrap();
        let (folder, root) = grants.folder(id)?;
        let (folder, root) = (folder.to_path_buf(), root.to_path_buf());
        let path =
            cartouche_files::create(&folder, &name, content.as_bytes(), &patterns, &allowed.0)?;
        let id = grants.grant_listed(&root, vec![path.clone()])[0];
        (path, id)
    };
    let document = cartouche_files::read(&path)?;
    remember(&recent, &path);
    Ok(opened(id, &path, document))
}

#[derive(Serialize)]
pub struct Renamed {
    id: Id,
    name: String,
    /// For display only; no command takes it.
    location: String,
}

/// A new name for a listed file, which keeps its number. The numbers are held while it is renamed,
/// so that no other command uses the old path meanwhile.
#[tauri::command]
pub async fn rename_file(
    grants: Granted<'_>,
    recent: Recents<'_>,
    allowed: State<'_, Patterns>,
    id: Id,
    name: String,
    patterns: Vec<String>,
) -> Result<Renamed, Failure> {
    let (old, new) = {
        let mut grants = grants.lock().unwrap();
        let old = grants.entry(id)?.to_path_buf();
        let new = cartouche_files::rename(&old, &name, &patterns, &allowed.0)?;
        grants.renamed(id, new.clone());
        (old, new)
    };
    if let Err(error) = recent.lock().unwrap().rename(&old, &new) {
        eprintln!("The list of recent files was not written: {error}");
    }
    Ok(Renamed {
        id,
        name: name_of(&new),
        location: cartouche_files::location(&new),
    })
}

/// Moves a listed file to the trash of the system; there is no permanent delete. The numbers are
/// held meanwhile, as for a rename.
#[tauri::command]
pub async fn delete_file(grants: Granted<'_>, recent: Recents<'_>, id: Id) -> Result<(), Failure> {
    let path = {
        let grants = grants.lock().unwrap();
        let path = grants.entry(id)?.to_path_buf();
        cartouche_files::delete(&path, cartouche_files::to_trash)?;
        path
    };
    if let Err(error) = recent.lock().unwrap().remove(&path) {
        eprintln!("The list of recent files was not written: {error}");
    }
    Ok(())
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

/// The print dialog of the system, for what the window shows in print. `window.print()` of the page
/// does nothing in the web view of macOS.
#[tauri::command]
pub fn print_window(window: WebviewWindow) -> Result<(), Failure> {
    window.print().map_err(other)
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

/// Whether the web part may look for an update of the app.
#[tauri::command]
pub fn updates_itself(check: State<'_, StartCheck>) -> bool {
    updates::offered(check.result.is_some(), bundle_type())
}

/// The canvas has drawn the elements of the file `id`. Does nothing without the check of the start;
/// with it, for the diagram of the command line, writes the result file and ends the app.
#[tauri::command]
pub fn report_shown(
    app: AppHandle,
    grants: Granted<'_>,
    check: State<'_, StartCheck>,
    id: Id,
) -> Result<(), Failure> {
    let (Some(result), Some(given)) = (&check.result, &check.given) else {
        return Ok(());
    };
    match cartouche_files::report_shown(result, given, &path_of(&grants, id)?) {
        Ok(true) => app.exit(0),
        Ok(false) => {}
        Err(error) => {
            eprintln!("The result of the start check was not written: {error}");
            app.exit(1);
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use cartouche_files::Document;
    use serde_json::json;

    use super::*;

    #[test]
    fn a_dialog_filters_by_the_ending_of_a_pattern() {
        let expected = if cfg!(target_os = "macos") {
            "yaml"
        } else {
            "uml.yaml"
        };

        assert_eq!(extension("*.uml.yaml"), expected);
        assert_eq!(extension(".uml.yaml"), expected);
        assert_eq!(extension("*.svg"), "svg");
        assert_eq!(extension("*compose.yaml"), "yaml");
        assert_eq!(extension("*compose.yml"), "yml");
    }

    #[test]
    fn the_name_of_a_path_is_its_last_part_or_else_all_of_it() {
        assert_eq!(name_of(Path::new("/diagrams/shop.er.yaml")), "shop.er.yaml");
        assert_eq!(name_of(Path::new("/")), "/");
    }

    #[test]
    fn an_opened_document_reaches_the_web_part_with_its_number_and_location() {
        let document = Document {
            name: "shop.er.yaml".into(),
            content: "entities: []".into(),
            stamp: "1".into(),
            read_only: true,
        };
        let id = Grants::default().grant("/diagrams/shop.er.yaml".into());

        let opened = opened(id, Path::new("/diagrams/shop.er.yaml"), document);

        assert_eq!(
            serde_json::to_value(opened).unwrap(),
            json!({
                "id": id,
                "name": "shop.er.yaml",
                "content": "entities: []",
                "stamp": "1",
                "readOnly": true,
                "location": "/diagrams/shop.er.yaml",
            })
        );
    }

    #[test]
    fn an_error_reaches_the_web_part_with_its_code_and_message() {
        let failure = Failure::from(Error::new(Code::NotFound, "gone".to_owned()));

        assert_eq!(
            serde_json::to_value(Requested::Failed(failure)).unwrap(),
            json!({ "code": Code::NotFound.as_str(), "message": "gone" })
        );
    }

    #[test]
    fn a_listed_folder_keeps_its_entries() {
        let mut grants = Grants::default();
        let folder = grants.grant_folder("/diagrams".into());
        let file = grants.grant("/diagrams/shop.er.yaml".into());
        let listed = Listed::Folder {
            id: folder,
            name: "diagrams".into(),
            entries: vec![Listed::File {
                id: file,
                name: "shop.er.yaml".into(),
            }],
            unreadable: false,
        };

        assert_eq!(
            serde_json::to_value(Entry::from(listed)).unwrap(),
            json!({
                "kind": "folder",
                "id": folder,
                "name": "diagrams",
                "entries": [{ "kind": "file", "id": file, "name": "shop.er.yaml" }],
                "unreadable": false,
            })
        );
    }
}
