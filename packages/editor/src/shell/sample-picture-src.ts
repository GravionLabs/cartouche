import type { SamplePicture } from '../documents/editor-kind';
import type { ThemeName } from '../theme/theme';

/**
 * The colors of a dark drawing under high contrast, as `high-contrast.css` sets them: black grounds, white
 * lines and a yellow main color.
 */
const HIGH_CONTRAST: Readonly<Record<string, string>> = {
  '#1b1b1f': '#000000', // background
  '#202127': '#000000', // card
  '#2e2e32': '#ffffff', // border
  '#dfdfd6': '#ffffff', // text
  '#98989f': '#e0e0e0', // muted
  '#8a94ce': '#ffd60a', // primary
};

/** The address of the picture for the `src` of an `img`, in the colors of the theme. */
export function samplePictureSrc(picture: SamplePicture, theme: ThemeName): string {
  let svg = theme === 'light' ? picture.light : picture.dark;
  if (theme === 'high-contrast') {
    svg = svg.replace(/#[0-9a-f]{6}/gi, (color) => HIGH_CONTRAST[color.toLowerCase()] ?? color);
  }
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
