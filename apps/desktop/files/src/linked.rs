//! The diagram that a document names by a relative path (ADR 1017). The path is a text that may come
//! from someone else, so it is refused by what it says before the disk is looked at, and what is
//! opened is read only when it is the file that was checked.

use std::fs::{self, File, OpenOptions};
use std::io;
use std::path::{Path, PathBuf};

use filepath::FilePath;

use crate::edit::endings;
use crate::error::name_of;
use crate::folder::hidden;
use crate::read::{Document, read_open};
use crate::{Code, Error};

/// A file that a document may name; whether there is one is not known yet.
#[derive(Debug, PartialEq, Eq)]
pub struct Linked {
    /// The folder the file must not leave.
    reach: PathBuf,
    /// The deepest folder of the open file that the path does not leave, without links.
    above: PathBuf,
    /// The folders below `above` and the file, as the path names them.
    named: Vec<String>,
    endings: Vec<String>,
}

/// The one answer for all that is outside, so that it does not say whether there is something.
fn outside() -> Error {
    Error::new(Code::Denied, "The path leads out of the folder.")
}

fn denied(why: &str) -> Error {
    Error::new(Code::Denied, why)
}

/// What `path`, written in the granted `file`, names. It is relative to the folder of `file` and stays
/// in the folder of `opened`, those the user opened, that holds `file`, or in the folder of `file`
/// when none does. `patterns` come from the web part; each has to be one of `allowed`.
pub fn linked(
    file: &Path,
    opened: &[PathBuf],
    path: &str,
    patterns: &[String],
    allowed: &[String],
) -> Result<Linked, Error> {
    let endings = endings(patterns, allowed)?;
    let folder = file.parent().unwrap_or(Path::new(""));
    let folder = fs::canonicalize(folder).map_err(|error| Error::io(folder, &error))?;
    resolve(&folder, opened, path, endings)
}

/// The rule, which asks nothing of the disk. `folder` is that of the open file, without links.
fn resolve(
    folder: &Path,
    opened: &[PathBuf],
    path: &str,
    endings: Vec<String>,
) -> Result<Linked, Error> {
    if path.is_empty() {
        return Err(denied("The path is empty."));
    }
    if path.contains('\0') {
        return Err(denied("The path is no path of a file."));
    }
    if !is_relative(path) {
        return Err(denied("The path is not relative."));
    }
    if path.contains('\\') {
        return Err(denied("The path has a backslash; folders end with \"/\"."));
    }
    // The outermost, when the user opened a folder and one in it.
    let reach = opened
        .iter()
        .filter(|root| folder.starts_with(root))
        .min_by_key(|root| root.components().count())
        .map_or(folder, PathBuf::as_path);

    let mut above = folder.to_path_buf();
    let mut named: Vec<String> = Vec::new();
    for part in path.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                // Also a path that comes back is refused: it would tell the name of the folder.
                if named.pop().is_none() && (above == reach || !above.pop()) {
                    return Err(outside());
                }
            }
            // On Windows a drive, or a stream of a file.
            _ if cfg!(windows) && part.contains(':') => {
                return Err(denied("The path is no path of a file."));
            }
            _ => named.push(part.to_owned()),
        }
    }
    let linked = Linked {
        reach: reach.to_path_buf(),
        above,
        named,
        endings,
    };
    linked.check_names(&linked.named)?;
    Ok(linked)
}

/// As `isRelativePath` of `packages/format`: no leading slash or backslash, and no scheme, which a
/// drive letter looks like too.
fn is_relative(path: &str) -> bool {
    let scheme = path.split_once(':').is_some_and(|(before, _)| {
        before.starts_with(|first: char| first.is_ascii_alphabetic())
            && before
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '.' | '-'))
    });
    !scheme && !path.starts_with(['/', '\\'])
}

impl Linked {
    /// The folder the file stays bound to once it is open.
    pub fn reach(&self) -> &Path {
        &self.reach
    }

    /// Reads the file and says where it is. No link is followed, also not one inside the folder, and
    /// nothing is read before the opened file is known to be the one that was checked.
    pub fn read(&self) -> Result<(PathBuf, Document), Error> {
        self.read_after(|| {})
    }

    /// `checked` runs between the check and the opening, where a test swaps the file.
    fn read_after(&self, checked: impl FnOnce()) -> Result<(PathBuf, Document), Error> {
        let path = self.find()?;
        checked();
        let file = open(&path).map_err(|error| Error::io(&path, &error))?;
        // Where the opened file is, whatever the path leads to by now.
        let place = file.path().map_err(|error| Error::io(&path, &error))?;
        if place != without_prefix(&path) {
            return Err(outside());
        }
        let document = read_open(&path, file)?;
        Ok((path, document))
    }

    /// The path of the file as the system spells it, once each part of it was looked at.
    fn find(&self) -> Result<PathBuf, Error> {
        let mut path = self.above.clone();
        for (at, name) in self.named.iter().enumerate() {
            path.push(name);
            let found = fs::symlink_metadata(&path).map_err(|error| missing(&path, &error))?;
            // Where a link leads is not looked at, so the answer says nothing about it.
            if found.is_symlink() {
                return Err(outside());
            }
            if hidden(&found) {
                return Err(is_hidden());
            }
            let last = at + 1 == self.named.len();
            if last && !found.is_file() {
                return Err(denied("The path names no regular file."));
            }
            if !last && !found.is_dir() {
                return Err(missing(&path, &io::ErrorKind::NotFound.into()));
            }
        }
        // Another spelling of a name, as in other letters or the short names of Windows, reaches the
        // same file on some systems: the names it really has have to pass too.
        let real = fs::canonicalize(&path).map_err(|error| missing(&path, &error))?;
        let below = real.strip_prefix(&self.above).map_err(|_| outside())?;
        let names: Vec<String> = below
            .components()
            .map(|part| part.as_os_str().to_string_lossy().into_owned())
            .collect();
        self.check_names(&names)?;
        Ok(real)
    }

    /// Refuses what is hidden by its name or has no ending of a diagram.
    fn check_names(&self, names: &[String]) -> Result<(), Error> {
        if names.iter().any(|name| name.starts_with('.')) {
            return Err(is_hidden());
        }
        let file = names.last().map(|name| name.to_lowercase());
        let diagram = file.is_some_and(|name| {
            self.endings
                .iter()
                .any(|ending| name.ends_with(ending.as_str()))
        });
        if !diagram {
            return Err(denied("The file does not have the ending of a diagram."));
        }
        Ok(())
    }
}

fn is_hidden() -> Error {
    denied("The path names a hidden file or folder.")
}

/// A part of the path that is not there, or why it cannot be looked at.
fn missing(path: &Path, error: &io::Error) -> Error {
    if error.kind() == io::ErrorKind::NotFound {
        let name = name_of(path);
        return Error::new(Code::NotFound, format!("There is no {name}."));
    }
    Error::io(path, error)
}

fn open(path: &Path) -> io::Result<File> {
    let mut options = OpenOptions::new();
    options.read(true);
    // A pipe swapped in for the file would else hold the app until someone writes into it.
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        const O_NONBLOCK: i32 = if cfg!(target_os = "linux") { 0o4000 } else { 4 };
        options.custom_flags(O_NONBLOCK);
    }
    options.open(path)
}

/// `path` as `FilePath` writes it, which leaves out the prefix `canonicalize` gives on Windows.
fn without_prefix(path: &Path) -> PathBuf {
    let text = path.to_str().filter(|_| cfg!(windows));
    if let Some(share) = text.and_then(|text| text.strip_prefix(r"\\?\UNC\")) {
        return PathBuf::from(format!(r"\\{share}"));
    }
    text.and_then(|text| text.strip_prefix(r"\\?\"))
        .map_or_else(|| path.to_path_buf(), PathBuf::from)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_folder::Folder;

    fn patterns() -> Vec<String> {
        vec!["*.uml.yaml".into(), "*.er.yaml".into()]
    }

    /// `root/a.uml.yaml`, `root/sub/b.uml.yaml`, `root/sub/deep/c.er.yaml`, and `secret.uml.yaml`
    /// beside `root`.
    struct Tree {
        root: PathBuf,
        outside: PathBuf,
        _folder: Folder,
    }

    impl Tree {
        fn new(name: &str) -> Self {
            let folder = Folder::new(name);
            let top = fs::canonicalize(&folder.0).unwrap();
            let root = top.join("root");
            fs::create_dir_all(root.join("sub").join("deep")).unwrap();
            fs::write(root.join("a.uml.yaml"), "a").unwrap();
            fs::write(root.join("sub").join("b.uml.yaml"), "b").unwrap();
            fs::write(root.join("sub").join("deep").join("c.er.yaml"), "c").unwrap();
            let outside = top.join("secret.uml.yaml");
            fs::write(&outside, "secret").unwrap();
            Tree {
                root,
                outside,
                _folder: folder,
            }
        }

        fn b(&self) -> PathBuf {
            self.root.join("sub").join("b.uml.yaml")
        }

        /// What `path` in `sub/b.uml.yaml` opens, with `root` opened.
        fn follow(&self, path: &str) -> Result<(PathBuf, Document), Error> {
            self.link(path)?.read()
        }

        fn link(&self, path: &str) -> Result<Linked, Error> {
            let opened = [self.root.clone()];
            linked(&self.b(), &opened, path, &patterns(), &patterns())
        }

        fn refusal(&self, path: &str) -> String {
            let error = self.follow(path).unwrap_err();
            assert_eq!(error.code, Code::Denied, "{path:?}: {error}");
            error.message
        }
    }

    #[test]
    fn opens_a_diagram_beside_or_below_the_open_file() {
        let tree = Tree::new("linked-below");
        let open = |path| {
            linked(&tree.b(), &[], path, &patterns(), &patterns())
                .and_then(|linked| linked.read())
                .map(|(path, document)| (path, document.content))
                .unwrap()
        };

        assert_eq!(open("b.uml.yaml"), (tree.b(), "b".into()));
        let deep = tree.root.join("sub").join("deep").join("c.er.yaml");
        for path in [
            "deep/c.er.yaml",
            "./deep//c.er.yaml",
            "gone/../deep/c.er.yaml",
        ] {
            assert_eq!(open(path), (deep.clone(), "c".into()), "{path}");
        }
    }

    #[test]
    fn opens_nothing_above_a_file_in_no_opened_folder() {
        let tree = Tree::new("linked-alone");
        let elsewhere = [tree.root.join("sub").join("deep")];

        for path in ["../a.uml.yaml", "../sub/b.uml.yaml"] {
            let refused = linked(&tree.b(), &elsewhere, path, &patterns(), &patterns());
            assert_eq!(refused.unwrap_err().code, Code::Denied, "{path}");
        }
    }

    #[test]
    fn opens_any_diagram_of_the_opened_folder_that_holds_the_file() {
        let tree = Tree::new("linked-opened");

        assert_eq!(tree.follow("../a.uml.yaml").unwrap().1.content, "a");
        // The folder in the opened one was opened too.
        let opened = [tree.root.join("sub"), tree.root.clone()];
        let linked = linked(
            &tree.b(),
            &opened,
            "../a.uml.yaml",
            &patterns(),
            &patterns(),
        )
        .unwrap();
        assert_eq!(linked.reach(), tree.root);
        assert_eq!(linked.read().unwrap().0, tree.root.join("a.uml.yaml"));
    }

    #[test]
    fn a_folder_whose_name_only_begins_alike_is_not_the_opened_one() {
        let tree = Tree::new("linked-alike");
        let opened = [tree.root.join("su")];

        let refused = linked(
            &tree.b(),
            &opened,
            "../a.uml.yaml",
            &patterns(),
            &patterns(),
        );

        assert_eq!(refused.unwrap_err().code, Code::Denied);
    }

    #[test]
    fn refuses_what_is_no_relative_path() {
        let tree = Tree::new("linked-absolute");
        let absolute = tree.root.join("a.uml.yaml").display().to_string();

        assert_eq!(tree.refusal(""), "The path is empty.");
        for path in [
            absolute.as_str(),
            "/a.uml.yaml",
            "//host/share/a.uml.yaml",
            r"\\host\share\a.uml.yaml",
            r"C:\a.uml.yaml",
            "C:a.uml.yaml",
            "file:b.uml.yaml",
            "https://x.test/a.uml.yaml",
        ] {
            assert_eq!(tree.refusal(path), "The path is not relative.", "{path}");
        }
        tree.refusal("b.uml.yaml\0.uml.yaml");
        tree.refusal("b.uml.yaml\0");
        tree.refusal(r"..\a.uml.yaml");
    }

    #[test]
    fn says_the_same_of_all_that_is_outside() {
        let tree = Tree::new("linked-outside");
        let there = tree.refusal("../../secret.uml.yaml");

        for path in [
            "../../none.uml.yaml",
            "../../none/secret.uml.yaml",
            "deep/../../../secret.uml.yaml",
            // Back into the folder, which would tell its name.
            "../../root/a.uml.yaml",
            "../../../../../../../../../../../../../../etc/x.uml.yaml",
        ] {
            assert_eq!(tree.refusal(path), there, "{path}");
        }
    }

    #[test]
    fn refuses_what_is_hidden_or_no_diagram_whether_it_is_there_or_not() {
        let tree = Tree::new("linked-hidden");
        let sub = tree.root.join("sub");
        fs::create_dir(sub.join(".git")).unwrap();
        fs::write(sub.join(".git").join("x.uml.yaml"), "x").unwrap();
        fs::write(sub.join(".x.uml.yaml"), "x").unwrap();
        fs::write(sub.join("notes.txt"), "x").unwrap();

        let hidden = tree.refusal(".x.uml.yaml");
        for path in [
            ".uml.yaml",
            ".gone.uml.yaml",
            ".git/x.uml.yaml",
            ".no/x.uml.yaml",
        ] {
            assert_eq!(tree.refusal(path), hidden, "{path}");
        }
        let ending = tree.refusal("notes.txt");
        for path in ["gone.txt", "b.uml.yaml/..", ".", "deep/", "b.uml.yaml.txt"] {
            assert_eq!(tree.refusal(path), ending, "{path}");
        }
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn refuses_a_file_that_the_system_hides() {
        let tree = Tree::new("linked-flag");
        let done = std::process::Command::new("chflags")
            .arg("hidden")
            .arg(tree.root.join("a.uml.yaml"))
            .status();
        assert!(done.unwrap().success());

        tree.refusal("../a.uml.yaml");
    }

    #[test]
    fn takes_only_the_patterns_of_the_build() {
        let tree = Tree::new("linked-patterns");
        fs::write(tree.root.join("sub").join("B2.UML.YAML"), "upper").unwrap();
        let read = |patterns: &[String]| {
            linked(&tree.b(), &[], "B2.UML.YAML", patterns, &self::patterns())
                .and_then(|linked| linked.read())
        };

        assert_eq!(read(&patterns()).unwrap().1.content, "upper");
        for refused in [&["*".to_owned()][..], &["*.er.yaml".to_owned()], &[]] {
            assert_eq!(read(refused).unwrap_err().code, Code::Denied);
        }
    }

    #[test]
    fn refuses_a_folder_and_misses_what_is_not_there() {
        let tree = Tree::new("linked-missing");
        fs::create_dir(tree.root.join("folder.uml.yaml")).unwrap();

        tree.refusal("../folder.uml.yaml");
        for path in ["gone.uml.yaml", "gone/x.uml.yaml", "b.uml.yaml/x.uml.yaml"] {
            let error = tree.follow(path).unwrap_err();
            assert_eq!(error.code, Code::NotFound, "{path}: {error}");
        }
    }

    #[cfg(unix)]
    #[test]
    fn refuses_a_pipe() {
        let tree = Tree::new("linked-pipe");
        let pipe = tree.root.join("pipe.uml.yaml");
        let made = std::process::Command::new("mkfifo").arg(&pipe).status();
        assert!(made.unwrap().success());

        tree.refusal("../pipe.uml.yaml");
    }

    #[cfg(unix)]
    #[test]
    fn follows_no_link_and_does_not_say_where_it_leads() {
        use std::os::unix::fs::symlink;
        let tree = Tree::new("linked-links");
        let top = tree.outside.parent().unwrap();
        symlink(&tree.outside, tree.root.join("file.uml.yaml")).unwrap();
        symlink(top.join("none"), tree.root.join("none.uml.yaml")).unwrap();
        symlink(top, tree.root.join("up")).unwrap();
        symlink(tree.b(), tree.root.join("inside.uml.yaml")).unwrap();

        let refused = tree.refusal("../file.uml.yaml");
        for path in [
            "../none.uml.yaml",
            "../up/secret.uml.yaml",
            "../up/none.uml.yaml",
            "../inside.uml.yaml",
        ] {
            assert_eq!(tree.refusal(path), refused, "{path}");
        }
    }

    #[cfg(unix)]
    #[test]
    fn reads_nothing_when_a_link_is_swapped_in_after_the_check() {
        use std::os::unix::fs::symlink;
        let tree = Tree::new("linked-swapped");
        let top = tree.outside.parent().unwrap();
        fs::create_dir(top.join("other")).unwrap();
        fs::write(top.join("other").join("b.uml.yaml"), "secret").unwrap();

        // The file itself.
        let file = tree.root.join("a.uml.yaml");
        let linked = tree.link("../a.uml.yaml").unwrap();
        let refused = linked.read_after(|| {
            fs::remove_file(&file).unwrap();
            symlink(&tree.outside, &file).unwrap();
        });
        assert_eq!(refused.unwrap_err().code, Code::Denied);

        // The folder it is in.
        let sub = tree.root.join("sub");
        let linked = tree.link("b.uml.yaml").unwrap();
        let refused = linked.read_after(|| {
            fs::rename(&sub, tree.root.join("moved")).unwrap();
            symlink(top.join("other"), &sub).unwrap();
        });
        assert_eq!(refused.unwrap_err().code, Code::Denied);
    }

    #[cfg(unix)]
    #[test]
    fn does_not_wait_for_a_pipe_swapped_in_after_the_check() {
        let tree = Tree::new("linked-swapped-pipe");
        let file = tree.root.join("a.uml.yaml");
        let linked = tree.link("../a.uml.yaml").unwrap();

        let refused = linked.read_after(|| {
            fs::remove_file(&file).unwrap();
            let made = std::process::Command::new("mkfifo").arg(&file).status();
            assert!(made.unwrap().success());
        });

        assert!(refused.unwrap_err().message.contains("not a file"));
    }

    #[test]
    fn opens_names_with_letters_of_any_script() {
        let tree = Tree::new("linked-letters");
        for name in ["Übersicht é.uml.yaml", "e\u{301}.uml.yaml", "図.uml.yaml"] {
            fs::write(tree.root.join(name), name).unwrap();

            assert_eq!(tree.follow(&format!("../{name}")).unwrap().1.content, name);
        }
    }

    #[test]
    fn refuses_a_file_above_the_limit() {
        let tree = Tree::new("linked-large");
        fs::write(tree.b(), vec![b'#'; 5_000_001]).unwrap();

        let error = tree.follow("b.uml.yaml").unwrap_err();

        assert!(error.message.contains("larger than 5 MB"), "{error}");
    }
}
