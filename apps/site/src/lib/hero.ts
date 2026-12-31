// The picture of the editor on the start page. `pnpm --filter @gravionlabs/cartouche-web capture`
// takes it; the size is that of the file, so that nothing jumps while it loads.

export const HERO_PICTURE = {
  width: 3200,
  height: 1800,
  alt: 'A class diagram of a library beside the YAML file it is drawn from, in the Cartouche editor',
} as const;

/** One picture per theme, with the class of Starlight that hides it in the other one. */
export function heroPictures(base: string) {
  const prefix = base.replace(/\/$/, '');
  return (['light', 'dark'] as const).map((theme) => ({
    ...HERO_PICTURE,
    src: `${prefix}/images/guide/hero-${theme}.png`,
    className: theme === 'light' ? 'dark:sl-hidden' : 'light:sl-hidden',
  }));
}

/** The pictures as the html of the hero's media. */
export function heroHtml(base: string): string {
  return heroPictures(base)
    .map(
      ({ src, className, width, height, alt }) =>
        `<img class="${className}" src="${src}" width="${width}" height="${height}" alt="${alt}" loading="eager" decoding="async">`,
    )
    .join('');
}
