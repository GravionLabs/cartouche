// Copied and adapted from Ariadne (https://github.com/GravionLabs/ariadne):
// packages/viewer/src/styles.ts at commit 58d8016414153d1d95d87b334252690f5e75b6d6.

import { THEMES, type SvgTheme } from '@gravionlabs/cartouche-uml';

/** The colors of a drawing that a page can set, each as `--cartouche-<name>`. */
const TONES = ['background', 'card', 'border', 'text', 'muted', 'primary'] as const;

/** A paint in a drawing. Text of the file cannot match: its quotes are escaped. */
const PAINT = / (fill|stroke)="(#[0-9a-f]{6})"/g;

/**
 * Marks every theme color of the dark drawing with its name, so that the CSS below decides what it
 * looks like. A color of the file may equal one of the theme; it is told apart by the light drawing of
 * the same diagram, where a theme color differs at the same place and a color of the file does not.
 */
export function markTones(dark: string, light: string): string {
  const inLight = Array.from(light.matchAll(PAINT), (paint) => paint[2]);
  let index = 0;
  return dark.replace(PAINT, (attribute, name, color) => {
    if (inLight[index++] === color) return attribute;
    const tone = TONES.find((key) => THEMES.dark[key] === color);
    return tone ? `${attribute} data-${name}="${tone}"` : attribute;
  });
}

const colors = (theme: SvgTheme, focus: string, selection: string): string =>
  [
    ...TONES.map((tone) => [tone, theme[tone]] as const),
    ['focus', focus] as const,
    ['selection', selection] as const,
  ]
    .map(([name, color]) => `--_${name}: var(--cartouche-${name}, ${color});`)
    .join(' ');

const LIGHT = `color-scheme: light; ${colors(THEMES.light, '#4f46e5', '#b45309')}`;
const DARK = `color-scheme: dark; ${colors(THEMES.dark, '#a5b4fc', '#fbbf24')}`;

const TONE_RULES = TONES.map(
  (tone) =>
    `.drawing [data-fill='${tone}'] { fill: var(--_${tone}); }\n` +
    `.drawing [data-stroke='${tone}'] { stroke: var(--_${tone}); }`,
).join('\n');

export const STYLES = `
:host { display: block; height: 320px; min-height: 160px; ${LIGHT} }
:host([theme='dark']) { ${DARK} }
@media (prefers-color-scheme: dark) {
  :host(:not([theme='light'])) { ${DARK} }
}
:host([hidden]) { display: none; }

.viewport {
  position: relative;
  box-sizing: border-box;
  height: 100%;
  min-height: inherit;
  overflow: clip;
  color: var(--_text);
  background: var(--_background);
  border: 1px solid var(--_border);
  border-radius: 8px;
  font-family: system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif;
  cursor: grab;
  touch-action: none;
  user-select: none;
  /* The layout has fixed the width of every text: nothing inherited from the page may change it. */
  direction: ltr;
  writing-mode: horizontal-tb;
  text-anchor: start;
  text-align: left;
  text-indent: 0;
  text-transform: none;
  letter-spacing: normal;
  word-spacing: normal;
  font-style: normal;
  font-variant: normal;
  font-weight: 400;
  font-stretch: normal;
  line-height: normal;
}
.viewport.dragging { cursor: grabbing; }
.viewport:focus-visible { outline: 2px solid var(--_focus); outline-offset: -2px; }
.stage { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
.stage svg { display: block; }
.hits { position: absolute; left: 0; top: 0; overflow: visible; }
${TONE_RULES}

.hit { cursor: pointer; outline: none; }
.hit > * { fill: transparent; stroke: transparent; stroke-width: 2; vector-effect: non-scaling-stroke; }
.hit > rect { pointer-events: all; }
.hit > path { fill: none; stroke-width: 12; pointer-events: stroke; }
.hit[aria-pressed='true'] > * { stroke: var(--_selection); }
.hit[aria-pressed='true'] > rect { stroke-width: 3; }
.hit[aria-pressed='true'] > path { stroke-opacity: 0.5; }
.hit:focus-visible > * { stroke: var(--_focus); }
.hit:focus-visible > path { stroke-opacity: 0.5; }

.toolbar { position: absolute; right: 10px; bottom: 10px; display: flex; gap: 4px; }
.toolbar[hidden] { display: none; }
.toolbar button {
  width: 32px;
  height: 32px;
  font: inherit;
  line-height: 1;
  color: inherit;
  background: var(--_card);
  border: 1px solid var(--_border);
  border-radius: 6px;
  cursor: pointer;
}
.toolbar button:hover { border-color: var(--_muted); }
.toolbar button:focus-visible { outline: 2px solid var(--_focus); outline-offset: 1px; }

.status {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  text-align: center;
  font-size: 14px;
  overflow-wrap: anywhere;
  pointer-events: none;
}
.status:empty { display: none; }
`;
