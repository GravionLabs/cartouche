# ADR 0004: The desktop shell is Tauri

- Status: Accepted
- Date: 2026-12-22
- Issues: #16, #2, #1
- Builds on: [ADR 0001](0001-stack-workspace-and-packages.md)

## Context

Besides the web app and the VS Code extension, Cartouche gets a desktop app. A browser cannot open a file with a double click, and outside Chromium it cannot save in place. The editor is an Angular app, so the desktop app is a shell around the same build. The usual choices are Tauri and Electron.

Ariadne planned a Tauri shell as well and dropped it on 2026-12-18 in favor of its web app, container and VS Code extension (GravionLabs/ariadne#221). That was a decision about the need for a desktop app there, not about Tauri. For Cartouche the desktop app is part of version 1.

The owner decided for Tauri on 2026-12-22, without measuring it against Electron first.

## Decision

The desktop app uses **Tauri 2**.

- Nixe, Poimen and MCP Studio already use Tauri with Angular. Problems and their solutions are known here.
- GravionLabs/ci has the building blocks for installers, signing and notarization on macOS, and the update file (`tauri/installers`, `tauri/draft-release`, `tauri-app.yml`).
- `@gravionlabs/helix-tauri` connects platform, app version and updater to the common frame.
- Tauri uses the web view of the system and ships no browser, which keeps installers small.
- Access to files is granted per command in the Rust part. The web part cannot reach the disk on its own.

`apps/desktop` holds the Rust part and loads the build of `apps/web`. The editor knows nothing of Tauri; access goes through the `Host` interface (its own ADR, #12).

## Consequences

- **Drawing can differ between systems.** Each has its own engine: WebView2 (Chromium) on Windows, WKWebView on macOS, WebKitGTK on Linux. Fonts, SVG markers and speed with large diagrams may differ, most likely on Linux, where the version depends on the distribution. Because nothing was measured beforehand, this shows only when the desktop app is built (#47).
- The editor may use only web features that all three engines have. New CSS and browser APIs are checked against WebKit before use. The File System Access API is not available in WebKit, which does not matter here because `TauriHost` handles files.
- **Size:** the installers stay small; in return the app depends on the web view that is installed.
- **Updates:** the Tauri updater installs only files signed with its own key. If that key is lost, installed apps can no longer be updated, so it is stored in 1Password and as a repository secret. An app from the `.deb` does not update itself: only the package system replaces its files.
- **Signing:** macOS is signed and notarized through GravionLabs/ci. Its workflow has no input for signing on Windows; without it Windows warns on installation. #49 settles that.
- **Tests:** most tests run in a browser against the web build. The Rust commands have tests of their own, and `TauriHost` runs the contract tests of `Host`. Tests of the whole app are possible on all three systems with WebdriverIO, but are kept few.
- Building needs Rust and the system libraries of each platform.
- If a system turns out to draw too badly, the way out is the web app on that system. A change to Electron would replace `apps/desktop` and `TauriHost`, not the editor.

## Alternatives

- **Electron.** It ships the same Chromium everywhere, so drawing is equal on all systems. It was not chosen because of the much larger installers and because workflow, bindings and experience for it do not exist here; it would be a second desktop stack to maintain.
- **Only an installable web app (PWA).** Hardly any effort, but no saving in place outside Chromium and no reliable file association.
- **No desktop app, as in Ariadne.** VS Code covers developers, but not people who draw diagrams without an editor for code.
