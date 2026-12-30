// The section "Notes and frames" of the lint rules page lists every code of the annotations with its
// severity, and no other.

import { describe, expect, it } from 'vitest';
import page from '../../../docs/guide/lint-rules.md?raw';
import { ANNOTATION_FINDING_SEVERITY } from './annotations';

describe('the section "Notes and frames" of the lint rules page', () => {
  it('lists each code once with its severity, and no other', () => {
    const section = page.split(/^## /m).find((part) => part.startsWith('Notes and frames\n')) ?? '';
    const rows = [...section.matchAll(/^\| `([a-z-]+)` \| (error|warning|info) \| .+ \|$/gm)];
    expect(rows.map(([, code, severity]) => [code, severity])).toEqual(
      Object.entries(ANNOTATION_FINDING_SEVERITY),
    );
  });
});
