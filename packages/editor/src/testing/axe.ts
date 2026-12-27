// Follows Ariadne (https://github.com/GravionLabs/ariadne): apps/web/src/app/testing/axe.ts and the
// target size check of apps/web/src/app/a11y.spec.ts at commit 58d8016.
import axe from 'axe-core';

/**
 * Rules that do not run, each with why.
 */
const OFF: Record<string, string> = {
  // jsdom has no layout and no colors; `theme/theme-contrast.spec.ts` checks the colors of the themes.
  'color-contrast': 'checked on the tokens of the themes',
  // A spec renders a part of a program; the landmarks of the page are the program's.
  region: 'the page around the editor is not rendered',
};

/**
 * Findings that stay, each with why. Only the named rule on an element that matches the selector.
 */
const EXCEPTIONS: readonly { rule: string; selector: string; reason: string }[] = [
  {
    rule: 'nested-interactive',
    selector: '.hx-tab-bar-tab',
    // `hx-tab-bar` of `@gravionlabs/helix-ui` draws it; to be changed there.
    reason:
      'the close button inside a tab is not in the tab order, and Delete on the tab does the same',
  },
];

/** Every axe finding under `root`, as `rule: selectors` lines, for specs to compare with `[]`. */
export async function axeFindings(root: Element = document.body): Promise<string[]> {
  const { violations } = await axe.run(root, {
    rules: Object.fromEntries(Object.keys(OFF).map((id) => [id, { enabled: false }])),
  });
  return violations.flatMap((v) => {
    const targets = v.nodes
      .map((node) => node.target.join(' '))
      .filter(
        (target) =>
          !EXCEPTIONS.some(
            ({ rule, selector }) =>
              rule === v.id && document.querySelector(target)?.matches(selector),
          ),
      );
    return targets.length ? [`${v.id}: ${targets.join(', ')}`] : [];
  });
}

/** WCAG 2.2, 2.5.8 target size (minimum), in px. */
const MIN_TARGET = 24;

/** Targets that may be narrower, each with why. Their height is checked all the same. */
const NARROW: readonly { selector: string; reason: string }[] = [
  {
    // The two splitters of the frame of the web app, as wide as the gap between its panels.
    selector: '.hx-app-shell-resizer',
    reason:
      'the keys of the splitter do the same as the pointer, and a 24 px target would lie over the ' +
      'scroll bar and the entries beside it',
  },
];

const TARGETS = [
  'button',
  'a[href]',
  'input:not([type=hidden])',
  'select',
  'textarea',
  'summary',
  '[role=button]',
  '[role=tab]',
  '[role^=menuitem]',
  '[role=separator][tabindex]',
].join(', ');

/**
 * The targets at and under `root` that the style sheets do not make at least 24×24 px. jsdom has no layout,
 * so what counts is what is declared: `width`, `height` or their `min-` forms. A size that is left
 * to the content counts as too small; `theme.css` gives every control the minimum, so a spec loads
 * it, and what fails here is a rule that takes it away again.
 */
export function smallTargets(root: Element = document.body): string[] {
  const px = (value: string) => {
    const number = parseFloat(value);
    if (value.endsWith('px')) return number;
    return value.endsWith('rem') ? number * 16 : 0;
  };
  const under = [...root.querySelectorAll<HTMLElement>(TARGETS)];
  return (root.matches(TARGETS) ? [root as HTMLElement, ...under] : under)
    .filter((element) => !element.closest('[hidden], [inert]'))
    .flatMap((element) => {
      // A check box is hit through its label around it, which is then the target.
      const target = element.matches('input[type=checkbox], input[type=radio]')
        ? (element.closest('label') ?? element)
        : element;
      const style = getComputedStyle(target);
      const width = Math.max(px(style.width), px(style.minWidth));
      const height = Math.max(px(style.height), px(style.minHeight));
      // A width of 100 % is that of the container, which is wider than a target.
      const wide =
        width >= MIN_TARGET ||
        style.width === '100%' ||
        NARROW.some(({ selector }) => target.matches(selector));
      if (wide && height >= MIN_TARGET) return [];
      const name = element.getAttribute('aria-label') ?? element.textContent?.trim().slice(0, 30);
      const classes = [...element.classList].map((c) => `.${c}`).join('');
      return [`${element.tagName.toLowerCase()}${classes} "${name}" ${width}×${height}`];
    });
}
