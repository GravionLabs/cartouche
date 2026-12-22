// Fields that commit on `change`, in a panel over the canvas.

/**
 * Has the focused field of the panel commit before a press elsewhere changes what is shown: the
 * canvas keeps the focus where it is. Returns what stops that.
 */
export function commitOnPressElsewhere(document: Document, panel: HTMLElement): () => void {
  const leave = (event: Event) => {
    if (panel.contains(event.target as Node)) return;
    const focused = document.activeElement as HTMLElement | null;
    if (focused && panel.contains(focused)) focused.blur();
  };
  document.addEventListener('pointerdown', leave, true);
  return () => document.removeEventListener('pointerdown', leave, true);
}

/** For `keydown` of the panel: what is typed is saved too. */
export function commitOnFileKey(event: KeyboardEvent): void {
  const key = event.key.toLowerCase();
  if (!(event.ctrlKey || event.metaKey) || (key !== 's' && key !== 'o')) return;
  event.target?.dispatchEvent(new Event('change', { bubbles: true }));
}
