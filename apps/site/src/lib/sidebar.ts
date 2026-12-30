/** The addresses of the site's own navigation: header, sidebar, and the one to the web app. */
// Adapted from apps/site/src/lib/sidebar.ts of GravionLabs/ariadne at 58d8016.
import { posix } from 'node:path';
import { routeOf } from './pages';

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

export interface SidebarGroup {
  label: string;
  items: SidebarItem[];
}

/** The samples are no file of `docs`: the overview links them by their public address. */
const SAMPLES_URL = 'https://gravionlabs.github.io/cartouche/samples/';

/** The group that starts collapsed, in the sidebar. */
const COLLAPSED = 'Reference';

/** The address on the site of a link of the overview; `undefined` when it leads to no page. */
function addressOf(href: string): string | undefined {
  if (href === SAMPLES_URL) return '/samples/';
  const [file = ''] = href.split('#');
  if (!file.endsWith('.md') || file.includes('://')) return undefined;
  return routeOf(posix.join('guide', file));
}

/**
 * The groups of `docs/guide/README.md`: each `## ` heading with the pages its list links, as
 * `- [Getting started](getting-started.md): …`. So a new page is added in one place. A page that is
 * listed twice, or before the first heading, is an error.
 */
export function guideGroups(readme: string): SidebarGroup[] {
  const groups: SidebarGroup[] = [];
  const listed = new Set<string>();
  for (const line of readme.split('\n')) {
    const heading = /^##\s+(.+?)\s*$/.exec(line)?.[1];
    if (heading) groups.push({ label: heading, items: [] });
    const [, text, href] = /^(?:-|\d+\.)\s+\[([^\]]+)\]\(([^)\s]+)\)/.exec(line) ?? [];
    const link = href && addressOf(href);
    if (!text || !link) continue;
    const group = groups.at(-1);
    if (!group) throw new Error(`The overview of the guide lists ${link} in no group.`);
    if (listed.has(link)) throw new Error(`The overview of the guide lists ${link} twice.`);
    listed.add(link);
    group.items.push({ text, link });
  }
  return groups.filter(({ items }) => items.length > 0);
}

/** The pages of the guide that are in a group of the overview, in its order. */
export function guidePages(readme: string): SidebarItem[] {
  return guideGroups(readme)
    .flatMap(({ items }) => items)
    .filter(({ link }) => link.startsWith('/guide/'));
}

/** The sidebar of the site (Starlight items): the groups of the overview, which leads the first. */
export function sidebarOf(readme: string) {
  return guideGroups(readme).map(({ label, items }, index) => ({
    label,
    collapsed: label === COLLAPSED,
    items: [
      ...(index === 0 ? [{ label: 'Overview', link: '/guide/' }] : []),
      ...items.map(({ text, link }) => ({ label: text, link })),
    ],
  }));
}

/**
 * Opens the groups around the link of the open page. Starlight does so too, but then restores the
 * groups as the reader left them, which closes the group of a page reached by a link of a text.
 */
export const OPEN_CURRENT_GROUP = `addEventListener('DOMContentLoaded', () => {
  let element = document.querySelector('#starlight__sidebar [aria-current="page"]');
  while ((element = element?.parentElement?.closest('details'))) element.open = true;
});`;
