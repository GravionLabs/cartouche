//! How the commands of the editor are arranged in the menu of each system.

/// A command as the editor hands it over.
#[derive(Debug, Clone, Default)]
pub struct Command {
    pub id: String,
    pub label: String,
    /// As in the editor's list of shortcuts, e.g. `Mod+Shift+S`.
    pub shortcut: Option<String>,
    pub enabled: bool,
    /// `File`, `Recent`, `Edit`, `View`, `Documents` or `Help`.
    pub group: String,
}

/// An item of the system, which acts on the focused text field or the window.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Native {
    About,
    Hide,
    HideOthers,
    ShowAll,
    Cut,
    Copy,
    Paste,
    SelectAll,
    Minimize,
    CloseWindow,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Entry {
    Command {
        id: String,
        label: String,
        accelerator: Option<String>,
        enabled: bool,
    },
    Native(Native),
    Separator,
    Submenu(Menu),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Menu {
    pub title: String,
    pub entries: Vec<Entry>,
}

/// The id of "Quit", which closes the window, so that unsaved documents are asked about.
pub const QUIT: &str = "quit";

/// The keys the system may catch for a menu item. Only those with `Mod`: a key alone or with `Alt`
/// types into text fields, and a menu would take it from them. The page listens for those itself.
pub fn accelerator(shortcut: &str) -> Option<String> {
    let keys = shortcut.strip_prefix("Mod+")?;
    Some(format!("CmdOrCtrl+{keys}"))
}

/// The id of the editor's command for the settings, whose place is the system's, not its group's.
const SETTINGS: &str = "settings";

/// The menu bar. On macOS it starts with the menu of the app, which has "Settings…" and "Quit";
/// elsewhere both end the menu "File".
pub fn menu_bar(mac: bool, commands: &[Command]) -> Vec<Menu> {
    let entry = |command: &Command| Entry::Command {
        id: command.id.clone(),
        label: command.label.clone(),
        accelerator: command.shortcut.as_deref().and_then(accelerator),
        enabled: command.enabled,
    };
    let of = |group: &str| -> Vec<Entry> {
        commands
            .iter()
            .filter(|command| command.group == group && command.id != SETTINGS)
            .map(entry)
            .collect()
    };
    let settings: Vec<Entry> = commands
        .iter()
        .filter(|command| command.id == SETTINGS)
        .map(|command| {
            entry(&Command {
                label: "Settings…".into(),
                ..command.clone()
            })
        })
        .collect();
    let quit = |label: &str| Entry::Command {
        id: QUIT.into(),
        label: label.into(),
        accelerator: Some("CmdOrCtrl+Q".into()),
        enabled: true,
    };
    let menu = |title: &str, sections: Vec<Vec<Entry>>| Menu {
        title: title.into(),
        entries: sections
            .into_iter()
            .filter(|section| !section.is_empty())
            .collect::<Vec<_>>()
            .join(&Entry::Separator),
    };
    let native = |items: &[Native]| items.iter().copied().map(Entry::Native).collect();

    let mut bar = Vec::new();
    if mac {
        bar.push(menu(
            "Cartouche",
            vec![
                native(&[Native::About]),
                settings.clone(),
                native(&[Native::Hide, Native::HideOthers, Native::ShowAll]),
                vec![quit("Quit Cartouche")],
            ],
        ));
    }
    let recent = of("Recent");
    let mut file = of("File");
    if !recent.is_empty() {
        file.push(Entry::Submenu(menu("Open Recent", vec![recent])));
    }
    let end = if mac {
        vec![file]
    } else {
        vec![file, settings, vec![quit("Quit")]]
    };
    bar.push(menu("File", end));
    // Undo and redo come first, as usual, then the clipboard, then what a kind adds.
    let (history, others): (Vec<_>, Vec<_>) = of("Edit").into_iter().partition(
        |entry| matches!(entry, Entry::Command { id, .. } if id == "undo" || id == "redo"),
    );
    bar.push(menu(
        "Edit",
        vec![
            history,
            native(&[Native::Cut, Native::Copy, Native::Paste, Native::SelectAll]),
            others,
        ],
    ));
    let view = menu("View", vec![of("View"), of("Documents")]);
    if !view.entries.is_empty() {
        bar.push(view);
    }
    if mac {
        bar.push(menu(
            "Window",
            vec![native(&[Native::Minimize, Native::CloseWindow])],
        ));
    }
    let help = of("Help");
    let about = if mac {
        Vec::new()
    } else {
        native(&[Native::About])
    };
    bar.push(menu("Help", vec![help, about]));
    bar
}

#[cfg(test)]
mod tests {
    use super::*;

    fn command(group: &str, id: &str, shortcut: Option<&str>) -> Command {
        Command {
            id: id.into(),
            label: id.into(),
            shortcut: shortcut.map(Into::into),
            enabled: true,
            group: group.into(),
        }
    }

    fn outline(menu: &Menu) -> Vec<String> {
        menu.entries
            .iter()
            .map(|entry| match entry {
                Entry::Command { id, .. } => id.clone(),
                Entry::Native(item) => format!("{item:?}"),
                Entry::Separator => "-".into(),
                Entry::Submenu(menu) => format!("{}>{}", menu.title, outline(menu).join(",")),
            })
            .collect()
    }

    fn commands() -> Vec<Command> {
        vec![
            command("File", "open", Some("Mod+O")),
            command("Recent", "recent:1", None),
            command("Edit", "delete", None),
            command("Edit", "undo", Some("Mod+Z")),
        ]
    }

    #[test]
    fn has_the_menu_of_the_app_on_macos() {
        let bar = menu_bar(true, &commands());
        let titles: Vec<_> = bar.iter().map(|menu| menu.title.as_str()).collect();

        assert_eq!(titles, ["Cartouche", "File", "Edit", "Window", "Help"]);
        assert_eq!(
            outline(&bar[0]),
            ["About", "-", "Hide", "HideOthers", "ShowAll", "-", "quit"]
        );
        assert_eq!(outline(&bar[1]), ["open", "Open Recent>recent:1"]);
        assert_eq!(
            outline(&bar[2]),
            [
                "undo",
                "-",
                "Cut",
                "Copy",
                "Paste",
                "SelectAll",
                "-",
                "delete"
            ]
        );
    }

    #[test]
    fn ends_the_file_menu_with_quit_elsewhere() {
        let bar = menu_bar(false, &commands());

        assert_eq!(bar[0].title, "File");
        assert_eq!(
            outline(&bar[0]),
            ["open", "Open Recent>recent:1", "-", "quit"]
        );
        assert_eq!(outline(bar.last().unwrap()), ["About"]);
    }

    #[test]
    fn has_the_settings_in_the_menu_of_the_app_on_macos_and_in_file_elsewhere() {
        let mut all = commands();
        all.push(command("View", "settings", Some("Mod+,")));

        for (mac, at, expected) in [
            (
                true,
                0,
                &[
                    "About",
                    "-",
                    "settings",
                    "-",
                    "Hide",
                    "HideOthers",
                    "ShowAll",
                    "-",
                    "quit",
                ][..],
            ),
            (
                false,
                0,
                &["open", "Open Recent>recent:1", "-", "settings", "-", "quit"][..],
            ),
        ] {
            let bar = menu_bar(mac, &all);
            assert_eq!(outline(&bar[at]), expected);
            assert!(bar[at].entries.contains(&Entry::Command {
                id: "settings".into(),
                label: "Settings…".into(),
                accelerator: Some("CmdOrCtrl+,".into()),
                enabled: true,
            }));
            // Nowhere else, also not in View, where its group would put it.
            let all_entries: Vec<_> = bar.iter().flat_map(outline).collect();
            assert_eq!(all_entries.iter().filter(|id| *id == "settings").count(), 1);
            assert!(bar.iter().all(|menu| menu.title != "View"));
        }
    }

    #[test]
    fn has_the_commands_of_the_frame_in_view() {
        let frame = [
            command("View", "palette", Some("Mod+K")),
            command("View", "toggle-sidebar", None),
            command("View", "toggle-inspector", None),
        ];

        for mac in [true, false] {
            let bar = menu_bar(mac, &frame);
            let view = bar.iter().find(|menu| menu.title == "View").unwrap();
            assert_eq!(
                outline(view),
                ["palette", "toggle-sidebar", "toggle-inspector"]
            );
        }
    }

    #[test]
    fn leaves_keys_without_mod_to_the_page() {
        assert_eq!(
            accelerator("Mod+Shift+S").as_deref(),
            Some("CmdOrCtrl+Shift+S")
        );
        for keys in ["Alt+W", "Delete", "0", "+", "?"] {
            assert_eq!(accelerator(keys), None, "{keys}");
        }
    }
}
