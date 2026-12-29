/**
 * On Windows, Chromium asks for its menu when the menu key is released, also after a cancelled
 * keydown, and of whatever has the focus by then: an entry of the menu, or the diagram while the menu
 * loads. This cancels the release and takes that one `contextmenu` before anything hears of it. A
 * press of the pointer or of another key ends it, and so does the release. Returns how to end it.
 */
export function holdOffSystemMenu(document: Document, key: string): () => void {
  const over = new AbortController();
  const options = { capture: true, signal: over.signal };
  const release = () => over.abort();
  document.addEventListener(
    'contextmenu',
    (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      release();
    },
    options,
  );
  document.addEventListener(
    'keyup',
    (event) => {
      if (event.key !== key) return;
      event.preventDefault();
      // The browser's menu, if it still comes, does so before the next task.
      setTimeout(release);
    },
    options,
  );
  document.addEventListener('pointerdown', release, options);
  document.addEventListener(
    'keydown',
    (event) => {
      if (!event.repeat) release();
    },
    options,
  );
  return release;
}
