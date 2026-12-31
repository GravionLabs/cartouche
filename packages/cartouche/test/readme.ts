// What the tests read from the README of the package.

/** The section about the functions of the package, up to the next one of its level. */
export function programSection(readme: string): string {
  const section = /^## In a program\n([\s\S]*?)(?=^## )/m.exec(readme)?.[1];
  if (!section) throw new Error('The README has no section "In a program".');
  return section;
}
