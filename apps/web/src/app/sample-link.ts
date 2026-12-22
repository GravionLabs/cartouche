// Follows Ariadne (https://github.com/GravionLabs/ariadne): apps/web/src/app/sample-link.ts at commit
// 58d8016.

import {
  DOCUMENT,
  type EnvironmentProviders,
  inject,
  provideEnvironmentInitializer,
} from '@angular/core';
import { DocumentFiles, EDITOR_KINDS, NewDocuments } from '@gravionlabs/cartouche-editor';
import { DEMO_START } from './demo/demo-start-token';

/** The address parameter that opens a sample: `…/app/?sample=observer`. */
export const SAMPLE_PARAM = 'sample';

/**
 * The sample id in the address, or null when there is none. It is taken out of the address when read
 * (no new entry in the history), so that a reload or a copied address does not open the sample again.
 * Other parameters and the hash stay.
 */
export function takeSampleParam(win: Window): string | null {
  const url = new URL(win.location.href);
  const id = url.searchParams.get(SAMPLE_PARAM);
  if (id === null) return null;
  url.searchParams.delete(SAMPLE_PARAM);
  win.history.replaceState(win.history.state, '', url);
  return id.trim();
}

/**
 * Opens an unsaved copy of the sample the address names when the app starts; an id that no kind has
 * gives a message. It runs before the router reads the address. Without a sample to open, the demo
 * opens its own ({@link DEMO_START}).
 */
export function provideSampleLink(): EnvironmentProviders {
  return provideEnvironmentInitializer(() => {
    const view = inject(DOCUMENT).defaultView;
    const id = view && takeSampleParam(view);
    if (id !== null) {
      for (const editor of inject(EDITOR_KINDS)) {
        const sample = editor.samples?.find((candidate) => candidate.id === id);
        if (sample) {
          void inject(NewDocuments).createSample(editor, sample, { unsaved: true });
          return;
        }
      }
      inject(DocumentFiles).report(`There is no sample "${id}".`);
    }
    void inject(DEMO_START)?.();
  });
}
