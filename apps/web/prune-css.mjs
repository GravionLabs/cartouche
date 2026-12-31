// Leaves out the styles of Helix that nothing uses.

/** The sections of `styles.css` of `helix-ui` that each component of Helix needs. */
const SECTIONS = {
  HxButton: ['button'],
  // The tree of the explorer; it has no filter and no check boxes.
  HxTree: ['tree'],
  HxTreeNode: [],
  HxTreeNodeTemplate: [],
  // The notices.
  HxMessageService: [],
  HxToast: ['toast'],
  // The bar scrolls with the scroller of the tabs and has a menu for those that do not fit.
  HxTabBar: ['tab-bar', 'tabs', 'menu'],
  HxTooltip: ['tooltip', 'kbd'],
  // The context menu of the canvas.
  HxMenu: ['menu'],
  HxMenuItem: [],
  // The frame of `@gravionlabs/helix-app` has a drawer and splitters inside.
  HxAppShell: ['drawer', 'splitter'],
  // Their styles are in `styles.css` and `workbench.css` of `helix-app`.
  HxActivityBar: [],
  HxActivityBarItem: [],
  HxAppToolbar: [],
  HxStatusBar: [],
  HxStatusZoom: [],
  HxStatusVersion: [],
  // The updates of the desktop app; their styles are in `styles.css` of `helix-app`.
  HxStatusUpdate: [],
  HxUpdateBackend: [],
  HxUpdateService: [],
  HxCommandPalette: ['dialog', 'button', 'quick-pick', 'kbd'],
  HxCommandRegistry: [],
  HxPaletteRegistry: [],
  HxPaletteButton: ['tooltip', 'kbd'],
  HxCommand: [],
  HxTheme: [],
  // A tree of pages, a list of them in a narrow window, and fields with the controls of the items
  // that the pages of Cartouche have.
  HxSettingsView: ['tree', 'list', 'field', 'input', 'select', 'switch', 'button'],
  HxSettingsRegistry: [],
  // The dialog of a new name in the explorer, and the name field of a new file.
  HxDialog: ['dialog', 'button'],
  HxDialogFooter: [],
  HxField: ['field'],
  HxInput: ['input'],
  // The choices of the export menu.
  HxRadio: ['radio'],
};

/** Needed by whatever opens an overlay. */
const ALWAYS = ['cdk-overlay'];

/** The sections for the Helix components that the sources name; fails for one not listed above. */
export function usedSections(sources) {
  const names = new Set(
    sources.flatMap((source) =>
      [
        ...source.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*'@gravionlabs\/helix-/g),
      ].flatMap(([, imported]) => imported.match(/\bHx[A-Za-z]+/g) ?? []),
    ),
  );
  const unknown = [...names].filter((name) => !(name in SECTIONS));
  if (unknown.length > 0) {
    throw new Error(`Add the styles of ${unknown.join(', ')} to SECTIONS in prune-css.mjs.`);
  }
  return [...ALWAYS, ...[...names].flatMap((name) => SECTIONS[name])];
}

/** A component of the styles starts with its name, then what it is, in two comments. */
const HEADING = /^ {2}\/\* ([a-z-]+) \*\/\n(?= {2}\/\*|(?<=cdk-overlay \*\/\n))/gm;

/** The styles with only these sections. */
export function pruneCore(css, wanted) {
  const headings = [...css.matchAll(HEADING)];
  const names = headings.map(([, name]) => name);
  const missing = wanted.filter((name) => !names.includes(name));
  if (missing.length > 0) throw new Error(`core.css has no section ${missing.join(', ')}.`);
  const end = css.lastIndexOf('}');
  const kept = headings.flatMap((heading, i) =>
    wanted.includes(heading[1]) ? [css.slice(heading.index, headings[i + 1]?.index ?? end)] : [],
  );
  return `${css.slice(0, headings[0].index)}${kept.join('')}}\n`;
}

const DECLARATION = /(--h-[a-z0-9-]+)\s*:([^;{}]*)(;?)/g;
const REFERENCE = /--h-[a-z0-9-]+/g;

/** `tokens.css` with only the tokens that the users name, and the tokens those are made of. */
export function pruneTokens(css, users) {
  const values = new Map();
  for (const [, name, value] of css.matchAll(DECLARATION)) {
    values.set(name, [...(values.get(name) ?? []), value]);
  }
  const used = new Set();
  const pending = users.flatMap((user) => user.match(REFERENCE) ?? []);
  while (pending.length > 0) {
    const name = pending.pop();
    if (used.has(name)) continue;
    used.add(name);
    for (const value of values.get(name) ?? []) pending.push(...(value.match(REFERENCE) ?? []));
  }
  return css.replace(DECLARATION, (declaration, name) => (used.has(name) ? declaration : ''));
}
