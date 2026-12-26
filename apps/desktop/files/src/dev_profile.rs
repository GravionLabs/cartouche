//! What `[profile.dev]` of the two workspaces has to keep: file and line in the backtraces of the
//! repository's own crates.

use std::backtrace::Backtrace;

#[test]
fn a_backtrace_names_file_and_line() {
    let backtrace = Backtrace::force_capture().to_string();

    let named = backtrace
        .lines()
        .any(|line| line.contains("dev_profile.rs:"));
    assert!(named, "no file and line of this crate in:\n{backtrace}");
}

/// This crate is not a member of the workspace of the app, so `package."*"` there applies to it.
#[test]
fn the_app_keeps_the_line_tables_of_this_crate() {
    let manifest = include_str!("../../src-tauri/Cargo.toml");
    let wanted = [
        concat!("[profile.dev.package.", env!("CARGO_PKG_NAME"), "]"),
        r#"debug = "line-tables-only""#,
    ];

    let lines: Vec<_> = manifest.lines().collect();
    assert!(lines.windows(2).any(|pair| pair == wanted));
}
