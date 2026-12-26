//! The file tabs of the session, kept in a file of the app's own so that they are open again after a
//! restart. A file is named by a token that says nothing about its path, and only a file the user
//! chose gets one: that of the run that stored it, or of this one.

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

use crate::error::name_of;
use crate::recent::id_of;
use crate::{Code, Error, Expect};

/// A file tab: the token of its file, and the draft that holds what was not saved in it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Tab {
    pub token: String,
    pub draft: Option<String>,
}

#[derive(Debug)]
pub struct Session {
    store: PathBuf,
    /// The path of each token.
    known: HashMap<String, PathBuf>,
    tabs: Vec<Tab>,
    active: Option<String>,
}

impl Session {
    /// The tabs kept in `store`; none when there is no such file or it cannot be read. A line is the
    /// mark of the tab in front (`*`), the draft and the path, separated by tabs; others are ignored.
    pub fn load(store: PathBuf) -> Self {
        let mut session = Session {
            store,
            known: HashMap::new(),
            tabs: Vec::new(),
            active: None,
        };
        let text = fs::read_to_string(&session.store).unwrap_or_default();
        for line in text.lines() {
            let mut fields = line.splitn(3, '\t');
            let (Some(mark @ ("" | "*")), Some(draft), Some(path)) =
                (fields.next(), fields.next(), fields.next())
            else {
                continue;
            };
            let path = Path::new(path);
            if !path.is_absolute() {
                continue;
            }
            let token = session.token(path);
            if mark == "*" {
                session.active = Some(token.clone());
            }
            session.tabs.push(Tab {
                token,
                draft: Some(draft.to_string()).filter(|draft| !draft.is_empty()),
            });
        }
        session
    }

    /// Only for a path the user chose.
    pub fn token(&mut self, path: &Path) -> String {
        let token = id_of(path);
        self.known.insert(token.clone(), path.to_path_buf());
        token
    }

    pub fn path(&self, token: &str) -> Result<PathBuf, Error> {
        self.known
            .get(token)
            .cloned()
            .ok_or_else(|| Error::new(Code::Denied, "This file is not of the session."))
    }

    /// The token, the name and the draft of each tab, and the token of the one in front.
    #[allow(clippy::type_complexity)]
    pub fn stored(&self) -> (Vec<(String, String, Option<String>)>, Option<String>) {
        let tabs = self
            .tabs
            .iter()
            .filter_map(|tab| {
                let name = name_of(self.known.get(&tab.token)?);
                Some((tab.token.clone(), name, tab.draft.clone()))
            })
            .collect();
        (tabs, self.active.clone())
    }

    /// Replaces the stored tabs, in one step. A token that was not given changes nothing.
    pub fn write(&mut self, tabs: &[Tab], active: Option<&str>) -> Result<(), Error> {
        let mut text = String::new();
        for tab in tabs {
            let path = self.path(&tab.token)?;
            // One line per tab: what cannot be written as one is not kept.
            let Some(path) = path.to_str().filter(|path| !path.contains(['\n', '\r'])) else {
                continue;
            };
            let mark = if active == Some(tab.token.as_str()) {
                "*"
            } else {
                ""
            };
            let draft = tab
                .draft
                .as_deref()
                .filter(|draft| !draft.contains(['\t', '\n', '\r']))
                .unwrap_or_default();
            text.push_str(&format!("{mark}\t{draft}\t{path}\n"));
        }
        if let Some(folder) = self.store.parent() {
            fs::create_dir_all(folder).map_err(|error| Error::io(folder, &error))?;
        }
        crate::write(&self.store, text.as_bytes(), Expect::Anything)?;
        self.tabs = tabs.to_vec();
        self.active = active.map(str::to_string);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_folder::Folder;

    fn file(name: &str) -> PathBuf {
        std::env::temp_dir().join(name)
    }

    fn tab(token: &str, draft: Option<&str>) -> Tab {
        Tab {
            token: token.to_string(),
            draft: draft.map(str::to_string),
        }
    }

    #[test]
    fn keeps_the_tabs_their_order_and_the_one_in_front_over_a_restart() {
        let folder = Folder::new("session");
        let store = folder.0.join("sub").join("open-files");
        let mut session = Session::load(store.clone());
        let a = session.token(&file("a.uml.yaml"));
        let b = session.token(&file("b.uml.yaml"));
        session
            .write(&[tab(&b, None), tab(&a, Some("d-1"))], Some(&a))
            .unwrap();

        let again = Session::load(store);

        assert_eq!(
            again.stored(),
            (
                vec![
                    (b.clone(), "b.uml.yaml".into(), None),
                    (a.clone(), "a.uml.yaml".into(), Some("d-1".into())),
                ],
                Some(a.clone())
            )
        );
        assert_eq!(again.path(&a).unwrap(), file("a.uml.yaml"));
    }

    #[test]
    fn names_only_files_the_user_chose() {
        let folder = Folder::new("chosen");
        let store = folder.0.join("open-files");
        let mut session = Session::load(store.clone());
        let a = session.token(&file("a.uml.yaml"));
        session.write(&[tab(&a, None)], None).unwrap();
        let path = file("b.uml.yaml");

        for token in [path.to_str().unwrap(), "0123456789abcdef"] {
            assert_eq!(session.path(token).unwrap_err().code, Code::Denied);
            let written = session.write(&[tab(token, None)], None);
            assert_eq!(written.unwrap_err().code, Code::Denied);
        }
        assert_eq!(Session::load(store).stored().0.len(), 1);
    }

    #[test]
    fn replaces_the_list_and_keeps_the_tokens_of_this_run() {
        let folder = Folder::new("replaced");
        let store = folder.0.join("open-files");
        let mut session = Session::load(store.clone());
        let a = session.token(&file("a.uml.yaml"));
        session.write(&[tab(&a, None)], Some(&a)).unwrap();

        session.write(&[], None).unwrap();

        assert_eq!(Session::load(store).stored(), (vec![], None));
        assert_eq!(session.path(&a).unwrap(), file("a.uml.yaml"));
    }

    #[test]
    fn ignores_what_is_damaged() {
        let folder = Folder::new("broken");
        let good = file("a.uml.yaml");
        let text = format!(
            "garbage\n\n?\t\t{good}\n\t\trelative.yaml\n\t\t{good}\n",
            good = good.display()
        );
        let store = folder.file("open-files", &text);

        let (tabs, active) = Session::load(store).stored();

        assert_eq!(tabs.len(), 1);
        assert_eq!(active, None);
        let binary = folder.0.join("binary");
        fs::write(&binary, [0xff, 0xfe, 0x00]).unwrap();
        assert!(Session::load(binary).stored().0.is_empty());
    }
}
