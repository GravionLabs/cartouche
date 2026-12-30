import '@gravionlabs/cartouche-code'; // forbidden
import '@gravionlabs/cartouche-format';
import '@gravionlabs/cartouche-er'; // forbidden
import '@gravionlabs/cartouche-c4'; // forbidden
import '@gravionlabs/cartouche-mindmap'; // forbidden
import '@gravionlabs/cartouche-flowchart'; // forbidden
import '@gravionlabs/cartouche-dfd'; // forbidden
import '@gravionlabs/cartouche-uml'; // forbidden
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
localStorage.getItem('key'); // forbidden
window.localStorage.setItem('key', 'value'); // forbidden
document.defaultView?.localStorage.clear(); // forbidden
sessionStorage.getItem('key'); // allowed
import '@gravionlabs/cartouche-viewer'; // forbidden
import '@gravionlabs/cartouche-drawing'; // forbidden
import '@gravionlabs/helix-app'; // forbidden
import '@gravionlabs/helix-app/workbench'; // forbidden
