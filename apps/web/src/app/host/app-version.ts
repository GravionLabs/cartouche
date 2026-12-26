import { HostExtensionToken } from '@gravionlabs/cartouche-editor';

/** The version of the program, which only the desktop app can say. */
export const APP_VERSION = new HostExtensionToken<Promise<string>>('app-version');
