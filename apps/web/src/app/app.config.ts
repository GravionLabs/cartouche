import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { HOST, provideEditorKinds } from '@gravionlabs/cartouche-editor';
import { provideHxTheme } from '@gravionlabs/helix-ui';
import { routes } from './app.routes';
import { BrowserHost } from './host/browser-host';
import { kinds } from './kinds';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    // The classes of the theme are set by `Theme` of the editor, which knows high contrast; Helix keeps off them.
    provideHxTheme({ manageDark: false }),
    { provide: HOST, useExisting: BrowserHost },
    provideEditorKinds(...kinds),
  ],
};
