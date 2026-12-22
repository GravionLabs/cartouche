import { ErrorHandler, provideBrowserGlobalErrorListeners } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { AppErrorHandler, HOST, provideEditorKinds } from '@gravionlabs/cartouche-editor';
import { provideHxTheme } from '@gravionlabs/helix-ui';
import { App } from './app';
import { kinds } from './kinds';
import { VsCodeHost, type VsCodeApi } from './vscode-host';

declare function acquireVsCodeApi(): VsCodeApi;

const host = new VsCodeHost(acquireVsCodeApi(), window);

bootstrapApplication(App, {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: ErrorHandler, useClass: AppErrorHandler },
    provideHxTheme({ manageDark: false }),
    { provide: HOST, useValue: host },
    provideEditorKinds(...kinds),
  ],
}).catch((error: unknown) => console.error(error));
