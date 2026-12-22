// The tests in a real VS Code. They open its window, so they run on Linux, under a screen that is not
// there (xvfb). Elsewhere they are skipped, unless CARTOUCHE_VSCODE_WINDOWS=1 allows the windows.
import { spawnSync } from 'node:child_process';

const windows = process.env['CARTOUCHE_VSCODE_WINDOWS'] === '1';

if (process.platform !== 'linux' && !windows) {
  console.log(
    'SKIPPED: the tests in VS Code would open windows here; apps/vscode/DEVELOPING.md says how to run them.',
  );
  process.exit(0);
}

const tests = ['playwright', 'test', '-c', 'test', ...process.argv.slice(2)];
const [command, args] = windows
  ? ['pnpm', ['exec', ...tests]]
  : ['xvfb-run', ['-a', '-s', '-screen 0 1440x900x24', 'pnpm', 'exec', ...tests]];
const env = { ...process.env };
// Without a screen of its own, Electron must not find the one of the desktop.
if (!windows) delete env['WAYLAND_DISPLAY'];
// Set in a terminal of VS Code; it would start the VS Code of the test as plain Node.
delete env['ELECTRON_RUN_AS_NODE'];
const result = spawnSync(command, args, {
  stdio: 'inherit',
  env,
  shell: process.platform === 'win32',
});
if (result.error) {
  console.error(`${command} could not be started (install xvfb): ${result.error.message}`);
}
process.exit(result.status ?? 1);
