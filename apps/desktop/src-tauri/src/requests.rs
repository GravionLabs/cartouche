//! Files opened with the app or dropped on it, kept until the web part takes them.

use std::ffi::OsString;
use std::path::PathBuf;
use std::sync::Mutex;

use tauri::ipc::Channel;

#[derive(Default)]
struct Waiting {
    paths: Vec<PathBuf>,
    /// Tells the web part that there is something to take.
    listener: Option<Channel<()>>,
}

pub struct Requests(Mutex<Waiting>);

impl Requests {
    /// The files the app was started with; options are none.
    pub fn from_arguments(arguments: impl Iterator<Item = OsString>) -> Self {
        let paths = arguments
            .filter(|argument| !argument.to_string_lossy().starts_with('-'))
            .filter_map(|argument| std::path::absolute(argument).ok())
            .collect();
        Requests(Mutex::new(Waiting {
            paths,
            listener: None,
        }))
    }

    pub fn add(&self, paths: Vec<PathBuf>) {
        let mut waiting = self.0.lock().unwrap();
        waiting.paths.extend(paths);
        tell(&waiting);
    }

    pub fn listen(&self, listener: Channel<()>) {
        let mut waiting = self.0.lock().unwrap();
        waiting.listener = Some(listener);
        tell(&waiting);
    }

    pub fn take(&self) -> Vec<PathBuf> {
        std::mem::take(&mut self.0.lock().unwrap().paths)
    }
}

fn tell(waiting: &Waiting) {
    if let Some(listener) = &waiting.listener
        && !waiting.paths.is_empty()
    {
        // A page that is gone takes them after its reload.
        let _ = listener.send(());
    }
}
