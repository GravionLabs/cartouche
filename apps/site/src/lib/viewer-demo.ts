// What the demo page of the viewer (src/pages/viewer-demo.astro) does around the element.

import { SAMPLE_GROUPS, type Sample } from './samples';

/** The samples to choose from: the first of each kind, in the order of the pages. */
export function demoSamples(samples: readonly Sample[]) {
  return SAMPLE_GROUPS.flatMap(({ kind, heading }) => {
    const sample = samples.find((candidate) => candidate.kind === kind);
    return sample ? [{ label: `${heading}: ${sample.title}`, text: sample.text }] : [];
  });
}

/** The `selection` of the `select` event of the element. */
export type Picked = { id: string; path: readonly (string | number)[] } | null;

export function pickedText(selection: Picked): string {
  if (!selection) return 'Nothing is picked.';
  return `Picked: ${selection.id} (${selection.path.join('.')})`;
}

export interface Demo {
  /** `<cartouche-diagram>`. */
  diagram: EventTarget & { source: string | null; theme: string | null };
  /** The list of the samples; its value is the text of the chosen one. */
  choice: EventTarget & { value: string };
  /** Where the picked element is shown. */
  picked: { textContent: string | null };
  /** The theme of the site, which its switch in the header sets. */
  siteTheme: () => string | undefined;
  onSiteTheme: (changed: () => void) => void;
}

export function connectDemo({ diagram, choice, picked, siteTheme, onSiteTheme }: Demo): void {
  // Not `auto`: the reader may have chosen another theme for the site than that of the system.
  const paint = () => {
    diagram.theme = siteTheme() === 'dark' ? 'dark' : 'light';
  };
  const show = () => {
    if (diagram.source === choice.value) return;
    diagram.source = choice.value;
    // A new diagram clears the selection without a `select`.
    picked.textContent = pickedText(null);
  };
  diagram.addEventListener('select', (event) => {
    picked.textContent = pickedText((event as CustomEvent<{ selection: Picked }>).detail.selection);
  });
  choice.addEventListener('change', show);
  onSiteTheme(paint);
  paint();
  // A browser may restore the choice of an earlier visit.
  show();
}
