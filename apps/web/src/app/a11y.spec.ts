/**
 * The accessibility checks of what the web app puts around the editor: its header and the dialog of
 * its questions. The editor has its own in `packages/editor/src/a11y.spec.ts`.
 */
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  classDiagramEditor,
  DocumentRegistry,
  HOST,
  RecentFiles,
  Theme,
  type ThemeName,
} from '@gravionlabs/cartouche-editor';
import { axeFindings, MemoryHost, smallTargets } from '@gravionlabs/cartouche-editor/testing';
import themeCss from '@gravionlabs/cartouche-editor/theme.css' with { loader: 'text' };
import highContrastCss from '@gravionlabs/cartouche-editor/high-contrast.css' with {
  loader: 'text',
};
import { App } from './app';
import { appConfig } from './app.config';

// jsdom has no ResizeObserver; the frame and f-flow use it.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const THEMES: readonly ThemeName[] = ['light', 'dark', 'high-contrast'];

async function open(question: boolean) {
  TestBed.configureTestingModule({ providers: appConfig.providers });
  const fixture = TestBed.createComponent(App);
  document.body.append(fixture.nativeElement);
  const settle = () => TestBed.inject(ApplicationRef).whenStable();
  await settle();
  if (question) {
    void TestBed.inject(HOST).confirm({
      title: 'Unsaved changes',
      message: 'Closing loses them.',
      answers: [
        { id: 'discard', label: 'Discard changes' },
        { id: 'cancel', label: 'Cancel' },
      ],
    });
    await settle();
  }
  return { settle };
}

const VIEWS = [
  { name: 'the header', question: false, shown: 'app-theme-menu button' },
  { name: 'a question', question: true, shown: 'app-question-dialog dialog[open]' },
];

const style = document.createElement('style');
const width = window.innerWidth;
const setWidth = (value: number) =>
  Object.defineProperty(window, 'innerWidth', { value, configurable: true, writable: true });

beforeAll(() => {
  style.textContent = themeCss + highContrastCss;
  document.head.append(style);
});
afterAll(() => style.remove());
beforeEach(() => localStorage.clear());
afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
});

describe.each(THEMES)('accessibility of the web app, %s theme', (theme) => {
  it('has no axe findings in the rail and the panel with the source', async () => {
    setWidth(1280);
    const { settle } = await open(false);
    TestBed.inject(Theme).choose(theme);
    document.querySelector<HTMLButtonElement>('[slot=activity-end] [data-id=source]')!.click();
    await settle();
    expect(document.querySelector('cx-docked-source-panel')).not.toBeNull();
    expect(await axeFindings()).toEqual([]);
    setWidth(width);
  });

  it.each(VIEWS)('has no axe findings in $name', async ({ question, shown }) => {
    const { settle } = await open(question);
    TestBed.inject(Theme).choose(theme);
    await settle();
    expect(document.querySelector(shown)).not.toBeNull();
    expect(await axeFindings()).toEqual([]);
  });
});

it.each(VIEWS)('has targets of at least 24×24 px in $name', async ({ question, shown }) => {
  await open(question);
  expect(document.querySelector(shown)).not.toBeNull();
  expect(smallTargets()).toEqual([]);
});

it.each(THEMES)('has no findings and small targets in the sidebar, %s theme', async (theme) => {
  const host = new MemoryHost();
  vi.spyOn(host, 'recentFiles').mockResolvedValue([{ id: 'a', name: 'a.uml.yaml' }]);
  TestBed.configureTestingModule({ providers: appConfig.providers });
  TestBed.overrideProvider(HOST, { useValue: host });
  const module = await classDiagramEditor.load();
  const fixture = TestBed.createComponent(App);
  document.body.append(fixture.nativeElement);
  TestBed.inject(Theme).choose(theme);
  TestBed.inject(DocumentRegistry).openLoaded(module, {
    model: module.kind.create('One'),
    name: 'One',
    unsaved: true,
  });
  await TestBed.inject(RecentFiles).refresh();
  await TestBed.inject(ApplicationRef).whenStable();
  const parts = 'hx-activity-bar, nav[slot=sidebar], hx-splitter';
  expect(document.querySelector('[data-recent-file]')).not.toBeNull();
  expect(document.querySelector('[data-open-document] .dot')).not.toBeNull();

  const found: string[] = [];
  for (const part of document.querySelectorAll<HTMLElement>(parts)) {
    found.push(...(await axeFindings(part)), ...smallTargets(part));
  }
  // Also those of the docked inspector: its rail and its splitter.
  expect(document.querySelectorAll(parts)).toHaveLength(5);
  expect(found).toEqual([]);
  // The exception of `smallTargets` (docs/STYLEGUIDE.md): the two splitters of the frame are as
  // wide as its gap, which `min-width` of `theme.css` would widen to 24 px. Their keys resize.
  const splitters = [...document.querySelectorAll<HTMLElement>('.hx-app-shell-resizer')];
  expect(splitters.map((s) => [s.getAttribute('tabindex'), getComputedStyle(s).minWidth])).toEqual([
    ['0', '0px'],
    ['0', '0px'],
  ]);
});
