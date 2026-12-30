//! A folder the user chose: which of its files are diagrams, and which folder was chosen last
//! (ADR 0020). Nothing here follows a symbolic link, and nothing is left out without saying so.

use std::fs::{self, DirEntry, Metadata};
use std::io;
use std::path::{Path, PathBuf};

use crate::error::name_of;
use crate::{Code, Error, Expect, Grants, Id};

/// Where a listing is cut.
#[derive(Debug, Clone, Copy)]
pub struct Limits {
    /// Levels of folders below the chosen one.
    pub depth: usize,
    /// Files and folders in the listing.
    pub entries: usize,
    /// Files and folders looked at, so that a large folder without diagrams ends too.
    pub looked: usize,
}

pub const LIMITS: Limits = Limits {
    depth: 8,
    entries: 5_000,
    looked: 50_000,
};

#[derive(Debug)]
pub struct Folder {
    pub path: PathBuf,
    pub name: String,
    pub folders: Vec<Folder>,
    /// The diagrams in it.
    pub files: Vec<PathBuf>,
    /// It could not be read; it then holds nothing.
    pub unreadable: bool,
}

/// The limits that were reached.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub struct Cut {
    pub depth: Option<usize>,
    pub entries: Option<usize>,
}

#[derive(Debug)]
pub struct Listing {
    pub root: Folder,
    pub cut: Cut,
}

/// An entry of a listing as the web part gets it: numbers and names, never a path.
#[derive(Debug, PartialEq, Eq)]
pub enum Listed {
    Folder {
        id: Id,
        name: String,
        entries: Vec<Listed>,
        unreadable: bool,
    },
    File {
        id: Id,
        name: String,
    },
}

impl Folder {
    /// Gives this listing of the chosen folder `root` its numbers, the folders before the files.
    pub fn number(self, grants: &mut Grants, root: &Path) -> Listed {
        let mut files = Vec::new();
        self.collect(&mut files);
        let mut ids = grants.grant_listed(root, files).into_iter();
        self.listed(grants, root, &mut ids)
    }

    fn collect(&self, files: &mut Vec<PathBuf>) {
        for folder in &self.folders {
            folder.collect(files);
        }
        files.extend(self.files.iter().cloned());
    }

    /// `ids` are those of the files, in the order of `collect`.
    fn listed(
        self,
        grants: &mut Grants,
        root: &Path,
        ids: &mut impl Iterator<Item = Id>,
    ) -> Listed {
        let mut entries: Vec<Listed> = self
            .folders
            .into_iter()
            .map(|folder| folder.listed(grants, root, ids))
            .collect();
        for file in &self.files {
            entries.push(Listed::File {
                id: ids.next().expect("a number for every file"),
                name: name_of(file),
            });
        }
        Listed::Folder {
            id: if self.path == root {
                grants.grant_folder(self.path)
            } else {
                grants.grant_subfolder(root, self.path)
            },
            name: self.name,
            entries,
            unreadable: self.unreadable,
        }
    }
}

/// A folder while the tree is walked.
struct Node {
    path: PathBuf,
    parent: usize,
    depth: usize,
    files: Vec<PathBuf>,
    unreadable: bool,
    /// It holds a diagram, somewhere below, or cannot be read.
    listed: bool,
}

/// What one folder holds that counts.
#[derive(Default)]
struct Content {
    folders: Vec<PathBuf>,
    files: Vec<PathBuf>,
}

/// The diagrams below `folder`, which is `level` folders below the chosen one. `patterns` come from
/// the web part; each has to be one of `allowed`, which the build of the app knows.
pub fn list(
    folder: &Path,
    level: usize,
    patterns: &[String],
    allowed: &[String],
    limits: Limits,
) -> Result<Listing, Error> {
    if let Some(refused) = patterns.iter().find(|pattern| !allowed.contains(pattern)) {
        return Err(Error::new(
            Code::Denied,
            format!("\"{refused}\" is no pattern of a diagram."),
        ));
    }
    let endings: Vec<String> = patterns
        .iter()
        .map(|pattern| pattern.trim_start_matches('*').to_lowercase())
        .collect();

    let mut nodes = vec![Node {
        path: folder.to_path_buf(),
        parent: 0,
        depth: level,
        files: Vec::new(),
        unreadable: false,
        listed: true,
    }];
    let mut cut = Cut::default();
    let (mut looked, mut listed) = (0, 0);
    let mut next = 0;
    // Level by level, so that a cut listing holds what is nearest.
    'walk: while next < nodes.len() {
        let at = next;
        next += 1;
        let mut content = Content::default();
        let read = read_folder(&nodes[at].path, &endings, limits, &mut looked, &mut content);
        let full = match read {
            Ok(full) => full,
            Err(error) if at == 0 => return Err(Error::io(folder, &error)),
            // Removed since its parent was read: it is no longer there to list.
            Err(error) if error.kind() == io::ErrorKind::NotFound => continue,
            Err(_) => {
                if !add(&mut nodes, at, 0, &mut listed, limits) {
                    cut.entries = Some(limits.entries);
                    break;
                }
                nodes[at].unreadable = true;
                continue;
            }
        };
        content.files.sort();
        for file in content.files {
            if !add(&mut nodes, at, 1, &mut listed, limits) {
                cut.entries = Some(limits.entries);
                break 'walk;
            }
            nodes[at].files.push(file);
        }
        if full {
            cut.entries = Some(limits.looked);
            break;
        }
        content.folders.sort();
        for path in content.folders {
            let depth = nodes[at].depth + 1;
            if depth > limits.depth {
                cut.depth = Some(limits.depth);
                continue;
            }
            nodes.push(Node {
                path,
                parent: at,
                depth,
                files: Vec::new(),
                unreadable: false,
                listed: false,
            });
        }
    }
    Ok(Listing {
        root: tree(nodes),
        cut,
    })
}

/// Lists the folder `at` and those above it that are not listed yet, with `files` files in it.
/// `false` when that is more than the listing holds; nothing is listed then.
fn add(nodes: &mut [Node], at: usize, files: usize, listed: &mut usize, limits: Limits) -> bool {
    let mut above = Vec::new();
    let mut current = at;
    while !nodes[current].listed {
        above.push(current);
        current = nodes[current].parent;
    }
    let total = *listed + above.len() + files;
    if total > limits.entries {
        return false;
    }
    *listed = total;
    for folder in above {
        nodes[folder].listed = true;
    }
    true
}

/// The listed folders as a tree. A folder comes after its parent in `nodes`.
fn tree(nodes: Vec<Node>) -> Folder {
    let mut folders: Vec<Vec<Folder>> = nodes.iter().map(|_| Vec::new()).collect();
    let mut root = None;
    for (at, node) in nodes.into_iter().enumerate().rev() {
        if !node.listed {
            continue;
        }
        let mut below = std::mem::take(&mut folders[at]);
        below.sort_by_cached_key(|folder| folder.name.to_lowercase());
        let mut files = node.files;
        files.sort_by_cached_key(|file| name_of(file).to_lowercase());
        let folder = Folder {
            name: name_of(&node.path),
            path: node.path,
            folders: below,
            files,
            unreadable: node.unreadable,
        };
        if at == 0 {
            root = Some(folder);
        } else {
            folders[node.parent].push(folder);
        }
    }
    root.expect("the chosen folder is always listed")
}

/// Puts the folders and diagrams of `folder` into `content`; `true` when as many entries were looked
/// at as may be, and more are left.
fn read_folder(
    folder: &Path,
    endings: &[String],
    limits: Limits,
    looked: &mut usize,
    content: &mut Content,
) -> io::Result<bool> {
    for entry in fs::read_dir(folder)? {
        let entry = entry?;
        if *looked >= limits.looked {
            return Ok(true);
        }
        *looked += 1;
        match look(&entry, endings, content) {
            // Removed while the folder was read.
            Err(error) if error.kind() == io::ErrorKind::NotFound => {}
            result => result?,
        }
    }
    Ok(false)
}

fn look(entry: &DirEntry, endings: &[String], content: &mut Content) -> io::Result<()> {
    let name = entry.file_name().to_string_lossy().into_owned();
    if name.starts_with('.') {
        return Ok(());
    }
    // Of the entry itself: a link is neither a folder nor a file here, and so is a junction.
    let kind = entry.file_type()?;
    if kind.is_dir() {
        if name != "node_modules" && name != "target" && !hidden(&entry.metadata()?) {
            content.folders.push(entry.path());
        }
    } else if kind.is_file() {
        let name = name.to_lowercase();
        if endings.iter().any(|ending| name.ends_with(ending)) && !hidden(&entry.metadata()?) {
            content.files.push(entry.path());
        }
    }
    Ok(())
}

/// Hidden by the system; a leading dot is looked at by the name.
#[cfg(target_os = "macos")]
pub(crate) fn hidden(found: &Metadata) -> bool {
    use std::os::macos::fs::MetadataExt;
    const UF_HIDDEN: u32 = 0x8000;
    found.st_flags() & UF_HIDDEN != 0
}

#[cfg(windows)]
pub(crate) fn hidden(found: &Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    const FILE_ATTRIBUTE_HIDDEN: u32 = 0x2;
    found.file_attributes() & FILE_ATTRIBUTE_HIDDEN != 0
}

#[cfg(not(any(target_os = "macos", windows)))]
pub(crate) fn hidden(_found: &Metadata) -> bool {
    false
}

/// The path of the folder chosen last, kept in a file of the app's own.
#[derive(Debug)]
pub struct LastFolder {
    store: PathBuf,
}

impl LastFolder {
    pub fn new(store: PathBuf) -> Self {
        LastFolder { store }
    }

    /// Only for a folder the user chose, as `canonicalize` names it.
    pub fn remember(&self, folder: &Path) -> Result<(), Error> {
        let Some(text) = folder.to_str() else {
            // What cannot be written is not kept, and neither is the one before it.
            self.forget();
            return Ok(());
        };
        if let Some(parent) = self.store.parent() {
            fs::create_dir_all(parent).map_err(|error| Error::io(parent, &error))?;
        }
        crate::write(&self.store, text.as_bytes(), Expect::Anything).map(|_| ())
    }

    /// The folder kept; one that is gone, or now reached through a link, is forgotten. One that only
    /// cannot be looked at now stays kept.
    pub fn recall(&self) -> Option<PathBuf> {
        let path = PathBuf::from(fs::read_to_string(&self.store).ok()?);
        let gone = match fs::canonicalize(&path) {
            Ok(real) if real == path && path.is_dir() => return Some(path),
            Ok(_) => true,
            Err(error) => matches!(
                error.kind(),
                io::ErrorKind::NotFound | io::ErrorKind::NotADirectory
            ),
        };
        if gone {
            self.forget();
        }
        None
    }

    fn forget(&self) {
        // Looked at again at the next start if it cannot be removed.
        let _ = fs::remove_file(&self.store);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_folder::Folder as Temp;

    fn patterns() -> Vec<String> {
        vec!["*.uml.yaml".into(), "*.er.yaml".into()]
    }

    fn put(folder: &Temp, path: &str) {
        let path = folder.0.join(path);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, "x").unwrap();
    }

    fn listed(folder: &Path, limits: Limits) -> Listing {
        list(folder, 0, &patterns(), &patterns(), limits).unwrap()
    }

    /// The paths of a listing from its root; a folder ends with `/`, an unreadable one with `!`.
    fn paths(listing: &Listing) -> Vec<String> {
        fn walk(folder: &Folder, prefix: &str, all: &mut Vec<String>) {
            for below in &folder.folders {
                let path = format!("{prefix}{}/", below.name);
                let mark = if below.unreadable { "!" } else { "" };
                all.push(format!("{path}{mark}"));
                walk(below, &path, all);
            }
            all.extend(
                folder
                    .files
                    .iter()
                    .map(|file| format!("{prefix}{}", name_of(file))),
            );
        }
        let mut all = Vec::new();
        walk(&listing.root, "", &mut all);
        all
    }

    #[test]
    fn lists_the_diagrams_and_only_the_folders_that_hold_one() {
        let folder = Temp::new("list");
        for path in [
            "b.ER.yaml",
            "A.uml.yaml",
            "notes.yaml",
            "x.development.json",
            "sub/deep/c.uml.yaml",
            "docs/readme.md",
            ".hidden/d.uml.yaml",
            ".e.uml.yaml",
            "node_modules/f.uml.yaml",
            "target/g.uml.yaml",
            "sub/target/h.uml.yaml",
        ] {
            put(&folder, path);
        }
        fs::create_dir(folder.0.join("dir.uml.yaml")).unwrap();

        let listing = listed(&folder.0, LIMITS);

        assert_eq!(
            paths(&listing),
            [
                "sub/",
                "sub/deep/",
                "sub/deep/c.uml.yaml",
                "A.uml.yaml",
                "b.ER.yaml"
            ]
        );
        assert_eq!(listing.cut, Cut::default());
    }

    #[test]
    fn refuses_a_pattern_the_build_does_not_know() {
        let folder = Temp::new("patterns");
        for pattern in ["*", "*.yaml", "*.development.json", "*.UML.yaml"] {
            let asked = [String::from("*.uml.yaml"), pattern.into()];
            let error = list(&folder.0, 0, &asked, &patterns(), LIMITS).unwrap_err();
            assert_eq!(error.code, Code::Denied, "{pattern}");
        }
    }

    #[test]
    fn lists_a_folder_of_any_name_that_was_chosen() {
        let folder = Temp::new("chosen");
        put(&folder, "target/a.uml.yaml");

        let listing = listed(&folder.0.join("target"), LIMITS);

        assert_eq!(paths(&listing), ["a.uml.yaml"]);
    }

    #[test]
    fn fails_for_a_chosen_folder_that_cannot_be_read() {
        let folder = Temp::new("gone");

        let error = list(&folder.0.join("gone"), 0, &patterns(), &patterns(), LIMITS).unwrap_err();

        assert_eq!(error.code, Code::NotFound);
    }

    #[cfg(unix)]
    #[test]
    fn marks_a_folder_that_cannot_be_read() {
        use std::os::unix::fs::PermissionsExt;
        let folder = Temp::new("unreadable");
        put(&folder, "closed/a.uml.yaml");
        let closed = folder.0.join("closed");
        fs::set_permissions(&closed, fs::Permissions::from_mode(0o000)).unwrap();
        // Root reads it all the same.
        let readable = fs::read_dir(&closed).is_ok();

        let listing = listed(&folder.0, LIMITS);
        fs::set_permissions(&closed, fs::Permissions::from_mode(0o700)).unwrap();

        if !readable {
            assert_eq!(paths(&listing), ["closed/!"]);
        }
    }

    #[cfg(unix)]
    #[test]
    fn follows_no_link() {
        use std::os::unix::fs::symlink;
        let folder = Temp::new("links");
        put(&folder, "out/a.uml.yaml");
        put(&folder, "in/b.uml.yaml");
        let root = folder.0.join("in");
        symlink(folder.0.join("out"), root.join("folder")).unwrap();
        symlink(folder.0.join("out/a.uml.yaml"), root.join("file.uml.yaml")).unwrap();

        assert_eq!(paths(&listed(&root, LIMITS)), ["b.uml.yaml"]);
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn skips_what_the_system_hides() {
        let folder = Temp::new("flags");
        put(&folder, "a.uml.yaml");
        put(&folder, "sub/b.uml.yaml");
        put(&folder, "c.uml.yaml");
        let done = std::process::Command::new("chflags")
            .arg("hidden")
            .args([folder.0.join("a.uml.yaml"), folder.0.join("sub")])
            .status()
            .unwrap();
        assert!(done.success());

        assert_eq!(paths(&listed(&folder.0, LIMITS)), ["c.uml.yaml"]);
    }

    #[test]
    fn says_that_it_is_cut_at_the_depth() {
        let folder = Temp::new("depth");
        put(&folder, "1/2/3/4/5/6/7/8/a.uml.yaml");

        assert_eq!(listed(&folder.0, LIMITS).cut, Cut::default());
        put(&folder, "1/2/3/4/5/6/7/8/9/b.uml.yaml");
        let listing = listed(&folder.0, LIMITS);

        assert_eq!(listing.cut.depth, Some(8));
        assert!(paths(&listing).contains(&"1/2/3/4/5/6/7/8/a.uml.yaml".to_string()));
        assert!(
            !paths(&listing)
                .iter()
                .any(|path| path.ends_with("b.uml.yaml"))
        );
        // A folder of the listing counts from the chosen one.
        let below = list(&folder.0.join("1"), 1, &patterns(), &patterns(), LIMITS).unwrap();
        assert_eq!(below.cut.depth, Some(8));
    }

    #[test]
    fn says_that_it_is_cut_at_the_number_of_entries() {
        let folder = Temp::new("entries");
        for path in ["a.uml.yaml", "b.uml.yaml", "sub/c.uml.yaml"] {
            put(&folder, path);
        }
        let limit = |entries| Limits { entries, ..LIMITS };

        // The folder and its file are two entries.
        assert_eq!(listed(&folder.0, limit(4)).cut, Cut::default());
        let listing = listed(&folder.0, limit(3));

        assert_eq!(listing.cut.entries, Some(3));
        assert_eq!(paths(&listing), ["a.uml.yaml", "b.uml.yaml"]);
    }

    #[test]
    fn says_that_it_is_cut_at_the_number_looked_at() {
        let folder = Temp::new("looked");
        for path in ["a.txt", "b.txt", "c.txt"] {
            put(&folder, path);
        }
        let limit = |looked| Limits { looked, ..LIMITS };

        assert_eq!(listed(&folder.0, limit(3)).cut, Cut::default());
        assert_eq!(listed(&folder.0, limit(2)).cut.entries, Some(2));
    }

    #[test]
    fn names_a_listing_by_numbers_that_stay() {
        let folder = Temp::new("numbered");
        put(&folder, "sub/a.uml.yaml");
        put(&folder, "b.uml.yaml");
        let root = fs::canonicalize(&folder.0).unwrap();
        let mut grants = Grants::default();
        let id = grants.grant_folder(root.clone());

        let first = listed(&root, LIMITS).root.number(&mut grants, &root);
        let again = listed(&root, LIMITS).root.number(&mut grants, &root);

        assert_eq!(first, again);
        let Listed::Folder {
            id: top, entries, ..
        } = first
        else {
            panic!("no folder");
        };
        assert_eq!(top, id);
        let [
            Listed::Folder {
                id: sub,
                entries: below,
                ..
            },
            Listed::File { id: b, name },
        ] = entries.as_slice()
        else {
            panic!("{entries:?}");
        };
        let [Listed::File { id: a, .. }] = below.as_slice() else {
            panic!("{below:?}");
        };
        assert_eq!(name, "b.uml.yaml");
        assert_eq!(
            grants.path(*a).unwrap(),
            root.join("sub").join("a.uml.yaml")
        );
        assert_eq!(grants.path(*b).unwrap(), root.join("b.uml.yaml"));
        assert_eq!(grants.folder(*sub).unwrap().0, root.join("sub"));
    }

    #[test]
    fn keeps_the_last_folder_over_a_restart_and_forgets_one_that_is_gone() {
        let folder = Temp::new("last");
        let chosen = fs::canonicalize(&folder.0).unwrap().join("chosen");
        fs::create_dir(&chosen).unwrap();
        let store = folder.0.join("config").join("last-folder");
        assert_eq!(LastFolder::new(store.clone()).recall(), None);

        LastFolder::new(store.clone()).remember(&chosen).unwrap();
        assert_eq!(
            LastFolder::new(store.clone()).recall(),
            Some(chosen.clone())
        );

        fs::remove_dir(&chosen).unwrap();
        assert_eq!(LastFolder::new(store.clone()).recall(), None);
        assert!(!store.exists());
    }

    #[cfg(unix)]
    #[test]
    fn forgets_a_last_folder_that_is_now_a_link() {
        let folder = Temp::new("last-link");
        let real = fs::canonicalize(&folder.0).unwrap();
        let (chosen, other) = (real.join("chosen"), real.join("other"));
        fs::create_dir(&other).unwrap();
        std::os::unix::fs::symlink(&other, &chosen).unwrap();
        let last = LastFolder::new(real.join("last-folder"));
        last.remember(&chosen).unwrap();

        assert_eq!(last.recall(), None);
        assert!(!real.join("last-folder").exists());
    }
}
