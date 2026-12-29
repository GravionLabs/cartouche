/** The addresses of the site's own navigation: header, sidebar, and the one to the web app. */
// Adapted from apps/site/src/lib/sidebar.ts of GravionLabs/ariadne at 58d8016.

export interface SidebarItem {
  text: string;
  link: string;
}

/** The links of the header, before the one to GitHub. */
export const NAV: readonly SidebarItem[] = [
  { text: 'Guide', link: '/guide/' },
  { text: 'Samples', link: '/samples/' },
  // Not a page of this site: the web app is put next to it (`scripts/assemble.mjs`).
  { text: 'Try the editor', link: '/app/' },
  { text: 'File format', link: '/specs/class-diagram-format/' },
];

/** The `base` of the site, with a slash at both ends; the one of GitHub Pages unless one is given. */
export function baseOf(value = '/cartouche/'): string {
  return `/${value}/`.replace(/\/{2,}/g, '/');
}

/** Whether a link leads to the web app, which the link check of the site cannot see. */
export function isApp(link: string, base: string): boolean {
  return link.split(/[?#]/)[0] === `${base}app/`;
}

/**
 * The pages of the guide in the order of the numbered list of `docs/guide/README.md`, so that a new
 * page is added in one place: `1. [Getting started](getting-started.md): …`.
 */
export function guidePages(readme: string): SidebarItem[] {
  const items: SidebarItem[] = [];
  for (const line of readme.split('\n')) {
    const [, text, page] = /^\d+\.\s+\[([^\]]+)\]\(([^)#\s]+)\.md(?:#[^)\s]*)?\)/.exec(line) ?? [];
    if (text && page) items.push({ text, link: `/guide/${page}/` });
  }
  return items;
}

/** The sidebar of the site (Starlight items): the guide, the samples, then the file formats. */
export function sidebarOf(readme: string) {
  const pages = guidePages(readme).map(({ text, link }) => ({ label: text, link }));
  return [
    { label: 'Guide', items: [{ label: 'Overview', link: '/guide/' }, ...pages] },
    { label: 'Samples', items: [{ label: 'All samples', link: '/samples/' }] },
    {
      label: 'File format',
      items: [
        { label: 'Class diagrams', link: '/specs/class-diagram-format/' },
        { label: 'Sequence diagrams', link: '/specs/sequence-diagram-format/' },
        { label: 'Entity-relationship diagrams', link: '/specs/er-diagram-format/' },
        { label: 'State diagrams', link: '/specs/state-diagram-format/' },
        { label: 'Activity diagrams', link: '/specs/activity-diagram-format/' },
        { label: 'Component diagrams', link: '/specs/component-diagram-format/' },
        { label: 'Use case diagrams', link: '/specs/use-case-diagram-format/' },
        { label: 'Deployment diagrams', link: '/specs/deployment-diagram-format/' },
        { label: 'C4 diagrams', link: '/specs/c4-diagram-format/' },
        { label: 'Mind maps', link: '/specs/mindmap-format/' },
        { label: 'Flowcharts', link: '/specs/flowchart-format/' },
      ],
    },
  ];
}
