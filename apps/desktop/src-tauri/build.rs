/// The commands of this app. Naming them here makes each one need a permission of its own, which
/// `capabilities/main.json` grants.
const COMMANDS: &[&str] = &[
    "open_files",
    "read_file",
    "save_file",
    "save_file_as",
    "export_files",
    "file_stamp",
    "watch_open_requests",
    "take_open_requests",
    "copy_text",
    "copy_image",
    "set_unsaved",
    "recent_files",
    "open_recent",
    "open_folder",
    "last_folder",
    "list_folder",
    "open_entry",
    "create_file",
    "rename_file",
    "delete_file",
    "open_linked",
    "watch_menu",
    "set_menu",
    "set_title",
    "print_window",
    "session_token",
    "read_session",
    "write_session",
    "open_session_file",
    "app_version",
    "report_shown",
    "updates_itself",
];

fn main() {
    let attributes = tauri_build::Attributes::new()
        .app_manifest(tauri_build::AppManifest::new().commands(COMMANDS));
    tauri_build::try_build(attributes).expect("failed to run tauri-build");
}
