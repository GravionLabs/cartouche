//! The check of the start of the app (docs/desktop.md): with `CARTOUCHE_START_CHECK` set, the app
//! writes into that file that it has shown the diagram it was started with, and ends.

use std::path::PathBuf;

const VARIABLE: &str = "CARTOUCHE_START_CHECK";

pub struct StartCheck {
    /// The result file; `None` without the variable, and the app then reports nothing.
    pub result: Option<PathBuf>,
    /// The diagram of the command line.
    pub given: Option<PathBuf>,
}

impl StartCheck {
    pub fn new(given: Option<PathBuf>) -> Self {
        let result = std::env::var_os(VARIABLE)
            .filter(|value| !value.is_empty())
            .map(PathBuf::from);
        StartCheck { result, given }
    }
}
