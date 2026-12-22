/**
 * The accessibility checks of what the web app puts around the editor: its header and the dialog of
 * its questions. The editor has its own in `packages/editor/src/a11y.spec.ts`.
 */
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HOST, Theme, type ThemeName } from '@gravionlabs/cartouche-editor';
import { axeFindings, smallTargets } from '@gravionlabs/cartouche-editor/testing';
import themeCss from '@gravionlabs/cartouche-editor/theme.css' with { loader: 'text' };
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
  { name: 'the header', question: false, shown: 'select[aria-label=Theme]' },
  { name: 'a question', question: true, shown: 'app-question-dialog dialog[open]' },
];

const style = document.createElement('style');

beforeAll(() => {
  style.textContent = themeCss;
  document.head.append(style);
});
afterAll(() => style.remove());
beforeEach(() => localStorage.clear());
afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
});

describe.each(THEMES)('accessibility of the web app, %s theme', (theme) => {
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
