import { NODE_COLORS } from '@gravionlabs/cartouche-format/color';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pruneCore, pruneTokens, usedSections } from './prune-css.mjs';

describe('usedSections', () => {
  it('lists the sections of the imported components, and those of overlays', () => {
    const sections = usedSections([
      "import { HxButton } from '@gravionlabs/helix-ui';",
      "import type {\n  HxTooltip,\n} from '@gravionlabs/helix-ui';",
    ]);

    expect(sections).toEqual(['cdk-overlay', 'button', 'tooltip', 'kbd']);
  });

  it('keeps only the sections of overlays without a component', () => {
    expect(usedSections(["import { HxButton } from './button';"])).toEqual(['cdk-overlay']);
  });

  it('fails for a component whose styles it does not know', () => {
    expect(() => usedSections(["import { HxTable } from '@gravionlabs/helix-ui';"])).toThrow(
      'HxTable',
    );
  });
});

describe('pruneCore', () => {
  const css = `@layer helix {
  /* cdk-overlay */
  .cdk-overlay-container {}
  /* button */
  /* A button. */
  .hx-button {}
  /* table */
  /* A table. */
  .hx-table {
    /* rows */
  }
}
`;

  it('keeps what stands before the sections and the wanted sections', () => {
    const pruned = pruneCore(css, ['cdk-overlay', 'button']);

    expect(pruned).toBe(`@layer helix {
  /* cdk-overlay */
  .cdk-overlay-container {}
  /* button */
  /* A button. */
  .hx-button {}
}
`);
  });

  it('keeps a comment inside a section with it', () => {
    expect(pruneCore(css, ['table'])).toContain('/* rows */');
  });

  it('fails for a section that the styles do not have', () => {
    expect(() => pruneCore(css, ['menu'])).toThrow('menu');
  });
});

describe('pruneTokens', () => {
  const css = `:root {
  --h-blue-500: #00f;
  --h-primary-color: var(--h-blue-500);
  --h-focus: 1px solid var(--h-primary-color);
  --h-red-500: #f00;
}
.dark {
  --h-primary-color: var(--h-sky-300);
  --h-sky-300: #0ff;
}
`;

  it('keeps the named tokens and all that they are made of, in every theme', () => {
    const pruned = pruneTokens(css, ['a { outline: var(--h-focus) }']);

    expect(pruned).toContain('--h-focus:');
    expect(pruned).toContain('--h-primary-color: var(--h-blue-500);');
    expect(pruned).toContain('--h-primary-color: var(--h-sky-300);');
    expect(pruned).toContain('--h-blue-500: #00f;');
    expect(pruned).toContain('--h-sky-300: #0ff;');
    expect(pruned).not.toContain('--h-red-500');
  });
});

describe('the generated tokens', () => {
  // Written by prepare.mjs, which runs before the tests.
  const tokens = readFileSync(new URL('src/generated/helix-tokens.css', import.meta.url), 'utf8');

  it.each(NODE_COLORS)('define the accent of the node color %s', (color) => {
    expect(tokens).toMatch(new RegExp(`--h-${color}-500\\s*:`));
  });
});
