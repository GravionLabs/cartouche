//! Size and place of the window are kept from one start to the next.

use std::path::PathBuf;
use std::sync::Mutex;

use cartouche_files::{Area, Expect, Geometry};
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, Window};

struct Kept {
    store: PathBuf,
    geometry: Mutex<Option<Geometry>>,
}

/// Puts the window where it was, or back onto a screen.
pub fn restore(app: &AppHandle, store: PathBuf) {
    let geometry = std::fs::read_to_string(&store)
        .ok()
        .and_then(|text| Geometry::from_text(&text));
    app.manage(Kept {
        store,
        geometry: Mutex::new(geometry),
    });
    let (Some(geometry), Some(window)) = (geometry, app.get_webview_window("main")) else {
        return;
    };
    let mut screens = window.available_monitors().unwrap_or_default();
    if let Ok(Some(main)) = window.primary_monitor() {
        // macOS lists no screen while the display sleeps, but still names the main one.
        if screens.is_empty() {
            screens.push(main);
        } else {
            screens.sort_by_key(|screen| screen.position() != main.position());
        }
    }
    let areas: Vec<Area> = screens
        .iter()
        .map(|screen| {
            let area = screen.work_area();
            Area {
                x: area.position.x,
                y: area.position.y,
                width: area.size.width,
                height: area.size.height,
            }
        })
        .collect();
    let shown = geometry.on_screen(&areas);
    // What cannot be set leaves the window as the configuration has it.
    let _ = window.set_size(PhysicalSize::new(shown.width, shown.height));
    // Without a screen to check it against, the place is left to the system.
    if !areas.is_empty() {
        let _ = window.set_position(PhysicalPosition::new(shown.x, shown.y));
    }
    if shown.maximized {
        let _ = window.maximize();
    }
}

/// Takes in a move or a new size. A minimized, maximized or full-screen window keeps the size and
/// place it goes back to.
pub fn note(window: &Window) {
    let Some(kept) = window.try_state::<Kept>() else {
        return;
    };
    if window.is_minimized().unwrap_or(false) || window.is_fullscreen().unwrap_or(false) {
        return;
    }
    let maximized = window.is_maximized().unwrap_or(false);
    let (Ok(position), Ok(size)) = (window.outer_position(), window.inner_size()) else {
        return;
    };
    let mut geometry = kept.geometry.lock().unwrap();
    *geometry = Some(match *geometry {
        Some(before) if maximized => Geometry {
            maximized,
            ..before
        },
        _ => Geometry {
            x: position.x,
            y: position.y,
            width: size.width,
            height: size.height,
            maximized,
        },
    });
}

pub fn save(app: &AppHandle) {
    // Also a window that was never moved or resized is kept as it is.
    if let Some(window) = app.get_webview_window("main") {
        note(&window.as_ref().window());
    }
    let Some(kept) = app.try_state::<Kept>() else {
        return;
    };
    let Some(geometry) = *kept.geometry.lock().unwrap() else {
        return;
    };
    let written = kept
        .store
        .parent()
        .is_none_or(|folder| std::fs::create_dir_all(folder).is_ok())
        && cartouche_files::write(&kept.store, geometry.to_text().as_bytes(), Expect::Anything)
            .is_ok();
    if !written {
        eprintln!("The size and place of the window were not written.");
    }
}

/// For a file that arrives while the app runs.
pub fn bring_to_front(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}
