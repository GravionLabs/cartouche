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

#[cfg(test)]
mod tests {
    use std::sync::Arc;
    use std::sync::atomic::{AtomicUsize, Ordering};

    use super::*;

    /// A listener and how often it was told.
    fn listener() -> (Channel<()>, Arc<AtomicUsize>) {
        let told = Arc::new(AtomicUsize::new(0));
        let count = told.clone();
        let channel = Channel::new(move |_| {
            count.fetch_add(1, Ordering::SeqCst);
            Ok(())
        });
        (channel, told)
    }

    #[test]
    fn waiting_files_are_told_once_there_is_a_listener() {
        let requests = Requests::starting_with(vec!["a.uml.yaml".into()]);
        let (channel, told) = listener();

        requests.listen(channel);

        assert_eq!(told.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn a_listener_is_told_of_files_added_later_and_not_of_none() {
        let requests = Requests::starting_with(Vec::new());
        let (channel, told) = listener();
        requests.listen(channel);
        requests.add(Vec::new());
        assert_eq!(told.load(Ordering::SeqCst), 0);

        requests.add(vec!["a.uml.yaml".into()]);

        assert_eq!(told.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn files_are_taken_once_in_the_order_they_came() {
        let requests = Requests::starting_with(vec!["a.uml.yaml".into()]);
        requests.add(vec!["b.er.yaml".into()]);

        assert_eq!(
            requests.take(),
            [PathBuf::from("a.uml.yaml"), PathBuf::from("b.er.yaml")]
        );
        assert_eq!(requests.take(), Vec::<PathBuf>::new());
    }
}
