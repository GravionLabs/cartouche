# Install

Each part of Cartouche comes from the [latest release](https://github.com/GravionLabs/cartouche/releases/latest); nothing has to be built. To try the editor without installing anything, open the [online demo](https://gravionlabs.github.io/cartouche/app/). The release also carries `SHA256SUMS`, the checksums of its files.

## Desktop app

The editor as an app that opens and saves files directly. Download the file for your system from the [latest release](https://github.com/GravionLabs/cartouche/releases/latest) and open it:

| System | File |
| :-- | :-- |
| macOS, Apple silicon | `Cartouche_<version>_aarch64.dmg` |
| macOS, Intel | `Cartouche_<version>_x64.dmg` |
| Windows | `Cartouche_<version>_x64-setup.exe` |
| Linux | `Cartouche_<version>_amd64.deb`, `Cartouche_<version>_amd64.AppImage` |

- On Windows the installer is not signed: SmartScreen warns, and "More info" → "Run anyway" starts it.
- On macOS, when the system refuses to open the app, allow it under System Settings → Privacy & Security → "Open Anyway".
- The app looks for a newer version at its start and installs it when you ask it to ([updates](../desktop.md#updates)). Installed from the `.deb`, it does not: install the newer `.deb` over it.

[The desktop app](../desktop.md) says more, such as which files it can reach.

## VS Code extension

Install [Cartouche from the Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=gravionlabs.cartouche-vscode); it needs VS Code 1.100 or newer:

```sh
code --install-extension gravionlabs.cartouche-vscode
```

Without the Marketplace, download `cartouche-vscode-<version>.vsix` from the [latest release](https://github.com/GravionLabs/cartouche/releases/latest) and install the file:

```sh
code --install-extension cartouche-vscode-<version>.vsix
```

[Cartouche in VS Code](vscode.md) says how to install it from within VS Code, and how to use it.

## Command line

The command `cartouche` needs Node 22.17 or later. It is not on npm yet; this installs it from the latest release:

```sh
npm install -g https://github.com/GravionLabs/cartouche/releases/latest/download/cartouche.tgz
```

`cartouche --version` prints the version. [Command line](command-line.md) describes what it does.

## Container image

The image serves the web app on your own machine; it needs Docker:

```sh
docker run -d --name cartouche -p 127.0.0.1:8080:8080 --read-only --tmpfs /tmp ghcr.io/gravionlabs/cartouche:latest
```

Open `http://localhost:8080`. The tags, updates and running it behind a proxy are described in [self-hosting](../self-hosting.md).
