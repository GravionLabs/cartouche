import '@gravionlabs/cartouche-code';
import '@gravionlabs/cartouche-format';
import '@gravionlabs/cartouche-uml';
import '@gravionlabs/cartouche-er';
import '@gravionlabs/cartouche-c4';
import '@gravionlabs/cartouche-mindmap';
import '@gravionlabs/cartouche-flowchart';
import '@gravionlabs/cartouche-dfd';
import '@gravionlabs/cartouche-markdown'; // forbidden
import '@gravionlabs/cartouche-editor';
import '@gravionlabs/cartouche-editor-protocol'; // forbidden
import '@gravionlabs/cartouche'; // forbidden
import '@angular/core';
import '@tauri-apps/api'; // forbidden
import '@gravionlabs/helix-tauri'; // forbidden
import 'vscode'; // forbidden

showOpenFilePicker(); // forbidden
new FileReader(); // forbidden
acquireVsCodeApi(); // forbidden
window.showSaveFilePicker(); // forbidden
globalThis.showDirectoryPicker(); // forbidden
URL.createObjectURL(new Blob()); // forbidden
window.__TAURI__.invoke(); // forbidden
new Blob(['text']); // allowed
import '@gravionlabs/cartouche-drawing'; // forbidden
import '@gravionlabs/helix-app'; // forbidden
import '@gravionlabs/helix-app/workbench'; // forbidden
