const loaded = new Map<string, Promise<void>>();

/**
 * Adds a style sheet of the app, once. It goes first in the head, so that the styles of the app and
 * of its components win over it, as they would if it were part of the first styles. One that does
 * not arrive is removed again, and the next call tries again.
 */
export function loadStylesheet(href: string): Promise<void> {
  let sheet = loaded.get(href);
  if (!sheet) {
    sheet = new Promise<void>((resolve, reject) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      link.onload = () => resolve();
      link.onerror = () => {
        link.remove();
        loaded.delete(href);
        reject(new Error(`The style sheet ${href} could not be loaded.`));
      };
      document.head.prepend(link);
    });
    loaded.set(href, sheet);
  }
  return sheet;
}
