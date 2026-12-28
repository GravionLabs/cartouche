//! The check of the start of the app (docs/desktop.md): with `CARTOUCHE_START_CHECK` set, the app
//! writes into that file that it has shown the diagram it was started with, and ends.

use std::ffi::OsString;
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
        Self::with(std::env::var_os(VARIABLE), given)
    }

    /// `value` is that of the variable.
    fn with(value: Option<OsString>, given: Option<PathBuf>) -> Self {
        let result = value.filter(|value| !value.is_empty()).map(PathBuf::from);
        StartCheck { result, given }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_value_names_the_result_file() {
        let check = StartCheck::with(Some("result".into()), Some("shop.er.yaml".into()));

        assert_eq!(check.result, Some(PathBuf::from("result")));
        assert_eq!(check.given, Some(PathBuf::from("shop.er.yaml")));
    }

    #[test]
    fn a_missing_or_empty_value_names_no_result_file() {
        for value in [None, Some(OsString::new())] {
            assert_eq!(StartCheck::with(value, None).result, None);
        }
    }
}
