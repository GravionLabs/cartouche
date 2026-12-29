// The colors of a drawing that follows light and dark. While it is drawn, such a color is one text with
// both values, which the drawings put into `fill` and `stroke` like any other; the finished SVG has the
// light one there, and a class whose rule gives it the dark one.

/** Two colors as one value for a `fill` or a `stroke`, until {@link followColorScheme}. */
const lightDark = (light: string, dark: string): string => `light-dark(${light}, ${dark})`;

/** Each color of `light` with the one of the same name in `dark`. */
export const lightDarkOf = <T extends { readonly [name in keyof T]: string }>(
  light: T,
  dark: T,
): T =>
  Object.fromEntries(
    Object.entries<string>(light).map(([name, color]) => [
      name,
      lightDark(color, dark[name as keyof T]),
    ]),
  ) as T;

/**
 * A tag. A text of the document cannot match: its brackets are escaped. It does not ask for a color:
 * a pattern that does takes quadratic time on a long tag with many of them that does not end.
 */
const TAG = /<[^<>]*>/g;
const PAINT = /(fill|stroke)="light-dark\(#(\w+), #(\w+)\)"/g;

/** The prefix with everything but letters, digits and inner hyphens as its code, to be part of a class. */
const classPrefix = (idPrefix: string): string =>
  idPrefix.replace(/^[0-9-]|[^A-Za-z0-9-]/gu, (c) => `_${c.codePointAt(0)!.toString(16)}_`);

/**
 * The markup with the light colors in its attributes, which a program without media queries shows,
 * and before it the style that puts the dark ones in their place. The classes start with `idPrefix`,
 * as a style holds for the whole page that an SVG is part of.
 */
export function followColorScheme(markup: string, idPrefix: string): string {
  const prefix = classPrefix(idPrefix);
  const rules = new Map<string, string>();
  const body = markup.replace(TAG, (tag) => {
    if (!tag.includes('"light-dark(')) return tag;
    const names: string[] = [];
    const light = tag.replace(PAINT, (_, property: string, day: string, night: string) => {
      const name = `${prefix}${property}-${day}-${night}`;
      rules.set(name, `.${name}{${property}:#${night}}`);
      names.push(name);
      return `${property}="#${day}"`;
    });
    const classes = names.join(' ');
    return light.includes(' class="')
      ? light.replace(' class="', ` class="${classes} `)
      : light.replace(/\/?>$/, (end) => ` class="${classes}"${end}`);
  });
  const style = `<style>@media (prefers-color-scheme:dark){${[...rules.values()].join('')}}</style>`;
  return `${style}\n${body}`;
}
