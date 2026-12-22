// Reading brings YAML with it, so this module is only imported by `load-reader.ts`, lazily.
export { createKindRegistry, openDocument } from '@gravionlabs/cartouche-format';
