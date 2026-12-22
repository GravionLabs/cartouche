//! Files opened with the app, by a second start or dropped on it, kept until the web part takes them.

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
    /// The files the app was started with.
    pub fn starting_with(paths: Vec<PathBuf>) -> Self {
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
