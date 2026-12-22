// Sets the classes of the theme before the first paint, so that the page does not flash. It does what
// `Theme` of the editor does once the app runs; `theme-boot.spec.ts` checks that the two agree.
(() => {
  let choice = null;
  try {
    choice = localStorage.getItem('cartouche-theme');
  } catch {
    // Storage is blocked: follow the system.
  }
  const matches = (query) => typeof matchMedia === 'function' && matchMedia(query).matches;
  if (!['light', 'dark', 'high-contrast'].includes(choice)) {
    if (matches('(prefers-contrast: more)')) choice = 'high-contrast';
    else choice = matches('(prefers-color-scheme: dark)') ? 'dark' : 'light';
  }
  const classes = document.documentElement.classList;
  classes.toggle('app-dark', choice !== 'light');
  classes.toggle('app-high-contrast', choice === 'high-contrast');
})();
