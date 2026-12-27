// What the app needs before it is built, served or tested: the icons, and the parts of the Helix
// styles that are used.
import { NODE_COLORS } from '@gravionlabs/cartouche-format/color';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import './copy-icons.mjs';
import { pruneCore, pruneTokens, usedSections } from './prune-css.mjs';

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const read = (relative) => readFileSync(path(relative), 'utf8');

/** The text of all files below a directory with one of these endings, without specs. */
function sources(directory, endings) {
  return readdirSync(path(directory), { recursive: true })
    .filter((name) => endings.some((end) => name.endsWith(end)) && !name.endsWith('.spec.ts'))
    .filter((name) => !name.startsWith('generated'))
    .map((name) => read(`${directory}/${String(name)}`));
}

const ours = [
  ...sources('src', ['.ts', '.html', '.css']),
  ...sources('../../packages/editor/src', ['.ts', '.html', '.css']),
];
const helix = 'node_modules/@gravionlabs';
// `styles.css` has every component; `core.css` lacks some, such as the tree of the settings.
const core = pruneCore(read(`${helix}/helix-ui/styles.css`), usedSections(ours));
const theirs = [
  core,
  read(`${helix}/helix-app/styles.css`),
  read(`${helix}/helix-app/workbench.css`),
  ...sources(`${helix}/helix-ui/fesm2022`, ['.mjs']),
  ...sources(`${helix}/helix-app/fesm2022`, ['.mjs']),
];
// The editor builds the name of the color of a node at run time, so no source writes it out.
const accents = NODE_COLORS.map((color) => `--h-${color}-500`);
const tokens = pruneTokens(read(`${helix}/helix-ui/tokens.css`), [...ours, ...theirs, ...accents]);

mkdirSync(path('src/generated'), { recursive: true });
writeFileSync(path('src/generated/helix-core.css'), core);
writeFileSync(path('src/generated/helix-tokens.css'), tokens);
