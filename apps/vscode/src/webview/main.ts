import {
  ErrorHandler,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { AppErrorHandler, HOST, provideEditorKinds } from '@gravionlabs/cartouche-editor';
import { provideHxTheme } from '@gravionlabs/helix-ui';
import { App } from './app';
import { kinds } from './kinds';
import { VsCodeHost, type VsCodeApi } from './vscode-host';
import { followVsCodeTheme } from './vscode-theme';

declare function acquireVsCodeApi(): VsCodeApi;

const host = new VsCodeHost(acquireVsCodeApi(), window, window);

bootstrapApplication(App, {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: ErrorHandler, useClass: AppErrorHandler },
    provideHxTheme({ manageDark: false }),
    // Before the first rendering, so that nothing is shown in another theme.
    provideAppInitializer(() => followVsCodeTheme(document.body)),
    { provide: HOST, useValue: host },
    provideEditorKinds(...kinds),
  ],
}).catch((error: unknown) => console.error(error));
