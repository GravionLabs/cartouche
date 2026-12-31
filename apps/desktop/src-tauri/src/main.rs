// No console window beside the app on Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod close;
mod commands;
mod menu;
mod requests;
mod start_check;
mod updates;
mod window;

use std::sync::Mutex;

use cartouche_files::{LastFolder, Recent, Session, requested_paths};
use tauri::{DragDropEvent, Manager, RunEvent, WindowEvent};

/// The `filePatterns` of the kinds the web app registers; a test there holds the file to them.
fn patterns() -> commands::Patterns {
    let list = include_str!("../../../web/src/app/host/desktop-file-patterns.json");
    commands::Patterns(serde_json::from_str(list).expect("desktop-file-patterns.json is a list"))
}

fn main() {
    let folder = std::env::current_dir().unwrap_or_default();
    let started_with = requested_paths(std::env::args_os().skip(1), &folder);
    let start_check = start_check::StartCheck::new(started_with.first().cloned());
    let app = tauri::Builder::default()
        // First, so that a second start ends before anything else happens.
        .plugin(tauri_plugin_single_instance::init(
            |app, arguments, folder| {
                let arguments = arguments.into_iter().skip(1).map(Into::into);
                let paths = requested_paths(arguments, folder.as_ref());
                app.state::<requests::Requests>().add(paths);
                window::bring_to_front(app);
            },
        ))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        // Only its updater is permitted (capabilities/main.json).
        .plugin(tauri_plugin_helix::init())
        .manage(Mutex::new(cartouche_files::Grants::default()))
        .manage(patterns())
        .manage(close::Unsaved::default())
        .manage(requests::Requests::starting_with(started_with))
        .manage(menu::MenuClicks::default())
        .manage(start_check)
        .invoke_handler(tauri::generate_handler![
            commands::open_files,
            commands::read_file,
            commands::save_file,
            commands::save_file_as,
            commands::export_files,
            commands::file_stamp,
            commands::watch_open_requests,
            commands::take_open_requests,
            commands::copy_text,
            commands::copy_image,
            commands::set_unsaved,
            commands::recent_files,
            commands::open_recent,
            commands::open_folder,
            commands::last_folder,
            commands::list_folder,
            commands::open_entry,
            commands::create_file,
            commands::rename_file,
            commands::delete_file,
            commands::open_linked,
            commands::watch_menu,
            commands::set_menu,
            commands::set_title,
            commands::print_window,
            commands::session_token,
            commands::read_session,
            commands::write_session,
            commands::open_session_file,
            commands::app_version,
            commands::report_shown,
            commands::updates_itself,
        ])
        .setup(|app| {
            let config = app.path().app_config_dir()?;
            app.manage(Mutex::new(Recent::load(config.join("recent-files"))));
            app.manage(Mutex::new(Session::load(config.join("open-files"))));
            app.manage(LastFolder::new(config.join("last-folder")));
            window::restore(app.handle(), config.join("window"));
            menu::setup(app.handle())?;
            Ok(())
        })
        .on_window_event(|window, event| match event {
            WindowEvent::Resized(_) | WindowEvent::Moved(_) => window::note(window),
            WindowEvent::CloseRequested { api, .. } if close::unsaved(window.app_handle()) => {
                window::save(window.app_handle());
                api.prevent_close();
                close::ask(window.app_handle());
            }
            WindowEvent::CloseRequested { .. } => window::save(window.app_handle()),
            WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) => {
                window.state::<requests::Requests>().add(paths.clone());
            }
            _ => {}
        })
        .build(tauri::generate_context!())
        .expect("error while running Cartouche");

    app.run(|app, event| {
        // macOS hands over files as an event, also those the app was started with.
        #[cfg(target_os = "macos")]
        if let RunEvent::Opened { urls } = &event {
            let paths = urls.iter().filter_map(|url| url.to_file_path().ok());
            app.state::<requests::Requests>().add(paths.collect());
            window::bring_to_front(app);
        }
        // Also after "Close without saving", which ends the app without closing the window.
        if let RunEvent::Exit = event {
            window::save(app);
        }
        // Without a code the user asked to quit; the app's own exit has one.
        if let RunEvent::ExitRequested {
            api, code: None, ..
        } = event
            && close::unsaved(app)
        {
            api.prevent_exit();
            close::ask(app);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn has_the_patterns_of_the_diagrams() {
        let patterns = patterns().0;

        for pattern in [
            "*.uml.yaml",
            "*.er.yaml",
            "*.c4.yaml",
            "*.dfd.yaml",
            "*.mindmap.yaml",
            "*.flow.yaml",
        ] {
            assert!(patterns.iter().any(|p| p == pattern), "{pattern}");
        }
        assert!(patterns.iter().all(|p| p.starts_with("*.")), "{patterns:?}");
    }
}
