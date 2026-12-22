import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { HOST } from '@gravionlabs/cartouche-editor';
import { provideHxTheme } from '@gravionlabs/helix-ui';
import { routes } from './app.routes';
import { WebHost } from './host/web-host';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    provideHxTheme({ storageKey: 'cartouche-theme' }),
    { provide: HOST, useExisting: WebHost },
  ],
};
