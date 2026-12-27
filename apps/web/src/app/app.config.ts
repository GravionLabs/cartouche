import { ApplicationConfig, ErrorHandler, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { AppErrorHandler, FOLDER_OPENER, provideEditorKinds } from '@gravionlabs/cartouche-editor';
import { provideHxTheme } from '@gravionlabs/helix-ui';
import { routes } from './app.routes';
import { demoProviders } from './demo/demo-providers';
import { Explorer } from './explorer/explorer';
import { provideBrowserHost } from './host/provide-browser-host';
import { kinds } from './kinds';
import { provideSampleLink } from './sample-link';
import { provideSettingsTab } from './settings/settings-tab';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: ErrorHandler, useClass: AppErrorHandler },
    provideRouter(routes, withComponentInputBinding()),
    // The classes of the theme are set by `Theme` of the editor, which knows high contrast; Helix keeps off them.
    provideHxTheme({ manageDark: false }),
    provideBrowserHost(),
    provideEditorKinds(...kinds),
    provideSampleLink(),
    provideSettingsTab(),
    { provide: FOLDER_OPENER, useExisting: Explorer },
    ...demoProviders,
  ],
};
