//! Closing the window or quitting with unsaved documents asks first. The web part says whether there
//! are any; the question is asked here, so that it needs no permission and no answer of the page.

use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};

#[derive(Default)]
pub struct Unsaved {
    pub any: AtomicBool,
    asking: AtomicBool,
}

pub fn unsaved(app: &AppHandle) -> bool {
    app.state::<Unsaved>().any.load(Ordering::SeqCst)
}

/// Quits when the user agrees to lose the changes; cancelling keeps everything open.
pub fn ask(app: &AppHandle) {
    if app.state::<Unsaved>().asking.swap(true, Ordering::SeqCst) {
        return;
    }
    let mut dialog = app
        .dialog()
        .message("There are documents with unsaved changes. Close Cartouche and lose them?")
        .title("Unsaved changes")
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancelCustom(
            "Close without saving".into(),
            "Cancel".into(),
        ));
    if let Some(window) = app.get_webview_window("main") {
        dialog = dialog.parent(&window);
    }
    let app = app.clone();
    dialog.show(move |close| {
        app.state::<Unsaved>().asking.store(false, Ordering::SeqCst);
        if close {
            app.exit(0);
        }
    });
}
