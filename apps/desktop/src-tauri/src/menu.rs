//! The native menu. Its commands are those of the editor; how they are arranged is in
//! `cartouche_files::menu_bar`. A click tells the web part the id of its command.

use std::sync::Mutex;

use cartouche_files::{Command, Entry, Menu, Native, QUIT, menu_bar};
use serde::Deserialize;
use tauri::ipc::Channel;
use tauri::menu::{
    AboutMetadata, IsMenuItem, Menu as TauriMenu, MenuItem, PredefinedMenuItem, Submenu,
};
use tauri::{AppHandle, Manager, Wry};

/// A command of the editor.
#[derive(Deserialize)]
pub struct Item {
    id: String,
    label: String,
    shortcut: Option<String>,
    enabled: bool,
    group: String,
}

#[derive(Default)]
pub struct MenuClicks(Mutex<Option<Channel<String>>>);

impl MenuClicks {
    pub fn listen(&self, listener: Channel<String>) {
        *self.0.lock().unwrap() = Some(listener);
    }

    fn tell(&self, id: &str) {
        if let Some(listener) = &*self.0.lock().unwrap() {
            // A page that is gone registers again after its reload.
            let _ = listener.send(id.to_owned());
        }
    }
}

/// The menu without the commands of the editor, which follow once it runs.
pub fn setup(app: &AppHandle) -> tauri::Result<()> {
    app.on_menu_event(|app, event| {
        if event.id() == QUIT {
            // macOS's own "Quit" ends the app without asking anyone, so this one closes the window.
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.close();
            }
        } else {
            app.state::<MenuClicks>().tell(event.id().as_ref());
        }
    });
    show(app, Vec::new())
}

pub fn show(app: &AppHandle, items: Vec<Item>) -> tauri::Result<()> {
    let commands: Vec<Command> = items
        .into_iter()
        .map(|item| Command {
            id: item.id,
            label: item.label,
            shortcut: item.shortcut,
            enabled: item.enabled,
            group: item.group,
        })
        .collect();
    let bar = menu_bar(cfg!(target_os = "macos"), &commands)
        .iter()
        .map(|menu| submenu(app, menu))
        .collect::<tauri::Result<Vec<_>>>()?;
    let items: Vec<&dyn IsMenuItem<Wry>> = bar.iter().map(|menu| menu as _).collect();
    app.set_menu(TauriMenu::with_items(app, &items)?)?;
    Ok(())
}

fn submenu(app: &AppHandle, menu: &Menu) -> tauri::Result<Submenu<Wry>> {
    let built = Submenu::new(app, &menu.title, true)?;
    for entry in &menu.entries {
        match entry {
            Entry::Command {
                id,
                label,
                accelerator,
                enabled,
            } => {
                // `&` marks the key of the menu; a file name may have one.
                let label = label.replace('&', "&&");
                let item = MenuItem::with_id(app, id, &label, *enabled, accelerator.as_deref())
                    // Keys the system does not know are left to the page.
                    .or_else(|_| MenuItem::with_id(app, id, &label, *enabled, None::<&str>))?;
                built.append(&item)?;
            }
            Entry::Native(item) => built.append(&native(app, *item)?)?,
            Entry::Separator => built.append(&PredefinedMenuItem::separator(app)?)?,
            Entry::Submenu(menu) => built.append(&submenu(app, menu)?)?,
        }
    }
    Ok(built)
}

fn native(app: &AppHandle, item: Native) -> tauri::Result<PredefinedMenuItem<Wry>> {
    match item {
        Native::About => PredefinedMenuItem::about(app, None, Some(AboutMetadata::default())),
        Native::Hide => PredefinedMenuItem::hide(app, None),
        Native::HideOthers => PredefinedMenuItem::hide_others(app, None),
        Native::ShowAll => PredefinedMenuItem::show_all(app, None),
        Native::Cut => PredefinedMenuItem::cut(app, None),
        Native::Copy => PredefinedMenuItem::copy(app, None),
        Native::Paste => PredefinedMenuItem::paste(app, None),
        Native::SelectAll => PredefinedMenuItem::select_all(app, None),
        Native::Minimize => PredefinedMenuItem::minimize(app, None),
        Native::CloseWindow => PredefinedMenuItem::close_window(app, None),
    }
}
