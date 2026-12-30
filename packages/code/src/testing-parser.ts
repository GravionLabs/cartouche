// The real grammars for the tests, loaded through Node.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { LoadParser } from './import';
import { createParser } from './parser';

const require = createRequire(import.meta.url);

export const loadTestParser: LoadParser = ({ grammar }) =>
  createParser({ grammar: readFileSync(require.resolve(`tree-sitter-c-sharp/${grammar}`)) });
