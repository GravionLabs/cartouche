// No console window beside the app on Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod close;
mod commands;
mod requests;

use std::sync::Mutex;

use tauri::{DragDropEvent, Manager, RunEvent, WindowEvent};

fn main() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .manage(Mutex::new(cartouche_files::Grants::default()))
        .manage(close::Unsaved::default())
        .manage(requests::Requests::from_arguments(
            std::env::args_os().skip(1),
        ))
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
        ])
        .setup(|app| {
            if cfg!(target_os = "macos") {
                close::quit_through_the_window(app.handle())?;
            }
            Ok(())
        })
        .on_window_event(|window, event| match event {
            WindowEvent::CloseRequested { api, .. } if close::unsaved(window.app_handle()) => {
                api.prevent_close();
                close::ask(window.app_handle());
            }
            WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) => {
                window.state::<requests::Requests>().add(paths.clone());
            }
            _ => {}
        })
        .build(tauri::generate_context!())
        .expect("error while running Cartouche");

    app.run(|app, event| {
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
