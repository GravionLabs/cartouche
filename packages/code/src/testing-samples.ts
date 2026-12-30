// The files of testdata/code/, read through Node.

import { readdirSync, readFileSync } from 'node:fs';
import type { CodeFile } from './import';

const CSHARP = new URL('../../../testdata/code/csharp/', import.meta.url);

export const csharpSamples: readonly CodeFile[] = readdirSync(CSHARP).map((path) => ({
  path,
  content: readFileSync(new URL(path, CSHARP), 'utf8'),
}));
