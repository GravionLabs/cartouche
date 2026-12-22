import { defineConfig } from 'vitest/config';

// The specs of the extension host; those of the webview run with `ng test`.
export default defineConfig({ test: { globals: true, include: ['src/*.spec.ts'] } });
