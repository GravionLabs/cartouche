# Accessibility: what only a person can check

The gate (`scripts/verify.sh`) checks the editor and the web app by itself:

- `packages/editor/src/a11y.spec.ts` and `apps/web/src/app/a11y.spec.ts` run axe on the shell, the tabs, the dialogs,
  the menus, the source panel, the inspector and the class diagram canvas, in the light, dark and high contrast themes,
  and check that targets are at least 24 by 24 px. The spec of the editor also covers the canvases of the other kinds
  of diagram in the editor and the walkthrough panel of a sequence diagram. The spec of the editor runs axe on every view
  in the light theme, and in the other two on the views that differ by theme; before a release
  (`scripts/verify.sh --whole`) it runs every view in all three.
- `packages/editor/src/theme/theme-contrast.spec.ts` checks the colors of the themes against WCAG AA.

They run without a browser: there is no layout, no painting and no screen reader. One target is measured in Chromium:
`apps/web/e2e/line-handles.spec.ts` checks the ends of a selected relation. What is on this list is left to a person. Run it before a release that changes the editor and record the result in the table at the end.

**A step that was not run is not marked as passed.** Open an issue for each difference.

## Exceptions of the automatic checks

| Check | Where | Why |
| :-- | :-- | :-- |
| axe `color-contrast` | everywhere | jsdom has no colors; the tokens are checked instead. Colors outside them are on this list. |
| axe `region` | everywhere | A spec renders a part of a program; the landmarks of the page belong to the program. |
| axe `nested-interactive` | the tabs | `hx-tab-bar` of `@gravionlabs/helix-ui` puts the close button inside the tab. It is not in the tab order, and `Delete` on the tab does the same. |

## Keyboard only

Do not touch the mouse.

| # | Step | Expect |
| :-- | :-- | :-- |
| 1 | `Tab` through the whole page, with a class diagram and the source panel open. | Every control is reached in an order that follows the page; the focus is always visible and never behind a panel. |
| 2 | Create a diagram with **New…**, and close the dialog once with `Esc`. | Focus moves into the dialog and afterwards back to where it was. |
| 3 | Add two classes, move one, draw a relation with `c`, choose its kind, rename a class with `F2`. | Every step works; focus is not lost. |
| 4 | Open the layout, grid, problems and export menus. | Arrows move in a menu, `Esc` closes it and focus returns to its button. |
| 5 | Resize the source panel with its separator, and leave the text editor. | The arrows resize; the text editor does not trap the focus. |

## Screen reader

NVDA with Firefox and Chrome on Windows, VoiceOver with Safari on macOS.

| # | Step | Expect |
| :-- | :-- | :-- |
| 1 | Walk the class diagram. | The diagram has a name; classes, packages and relations are spoken with their names and kinds. |
| 2 | Select, move and delete an element. | Each change is announced or can be read at once. |
| 3 | Change fields in the inspector; type a member that cannot be read. | Every field has its label; the error is spoken. |
| 4 | Type invalid YAML in the source panel. | The status line says what is wrong and where. |
| 5 | Cause a notice, a problem and an unsaved change. | Each is told in words, not only by color or a mark. |

## Sight

| # | Step | Expect |
| :-- | :-- | :-- |
| 1 | Light, dark and high contrast: the source panel, error and notice texts, the inspector, colored classes. | Text and marks read, also where the colors are not the tokens of the theme. |
| 2 | Zoom the browser to 200 % and 400 %, and set the window to 320 px wide. | Nothing is cut off or covered for good. |
| 3 | With a pointer or a finger: the dot of a class, the ends of a selected relation, the separator, the close mark of a tab. | Each is hit easily; the areas of neighbors do not steal the press. |
| 4 | Turn on forced colors (Windows contrast themes) and reduced motion. | Nothing disappears; nothing moves that need not. |

## Results

| Date | Tester | Environment (OS, browser, assistive technology, theme) | Tables run | Result | Issues |
| :-- | :-- | :-- | :-- | :-- | :-- |
|  |  |  |  |  |  |
