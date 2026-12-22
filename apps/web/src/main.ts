import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';
import { appConfig } from './app/app.config';
import { desktopProviders } from './app/host/desktop';

desktopProviders(window)
  // Later providers win: the host of the desktop app takes the place of the browser's.
  .then((desktop) => bootstrapApplication(App, { providers: [...appConfig.providers, ...desktop] }))
  .catch((error: unknown) => console.error(error));
