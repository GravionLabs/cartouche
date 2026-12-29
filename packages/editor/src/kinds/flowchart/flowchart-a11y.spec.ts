// axe on the views of a flowchart under every theme, beside `a11y.spec.ts`, which checks the other
// kinds and would outgrow its size with these.
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { parseFlowchart } from '@gravionlabs/cartouche-flowchart';
import { DocumentRegistry } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { axeFindings, smallTargets } from '../../testing/axe';
import themeCss from '../../theme/theme.css' with { loader: 'text' };
import { Theme, type ThemeName } from '../../theme/theme';
import { flowchartEditor } from './flowchart-editor';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const SAMPLE = `kind: flowchart
version: 1
name: Order
nodes:
  - id: stock
    shape: decision
    text: In stock?
  - id: store
    shape: database
    text: Orders
    color: blue
  - id: ship
    type: group
    text: Shipping
  - id: pack
    text: Pack
    parent: ship
lines:
  - id: yes
    from: stock
    to: pack
    text: yes
  - id: save
    from: stock
    to: store
    style: dotted
`;

const THEMES: readonly ThemeName[] = ['light', 'dark', 'high-contrast'];

const VIEWS = [
  { name: 'a flowchart', text: SAMPLE, shown: '.flow-node', naming: false },
  {
    name: 'an empty flowchart',
    text: 'kind: flowchart\nversion: 1\nname: Empty\n',
    shown: 'cx-flowchart-canvas .empty-diagram button',
    naming: false,
  },
  {
    name: 'the text of a node being typed',
    text: SAMPLE,
    shown: 'cx-flowchart-canvas .rename',
    naming: true,
  },
];

const style = document.createElement('style');
let shownElement: HTMLElement | undefined;
let destroy: (() => void) | undefined;

beforeAll(async () => {
  style.textContent = themeCss;
  document.head.append(style);
  // The first run of axe takes seconds on a busy machine.
  await axeFindings();
}, 30_000);

afterAll(() => style.remove());

afterEach(() => {
  destroy?.();
  shownElement?.remove();
});

async function show({ text, shown, naming }: (typeof VIEWS)[number]): Promise<void> {
  TestBed.configureTestingModule({
    providers: [{ provide: HOST, useValue: new MemoryHost() }, provideEditorKinds(flowchartEditor)],
  });
  const fixture = TestBed.createComponent(Shell);
  destroy = () => fixture.destroy();
  shownElement = fixture.nativeElement as HTMLElement;
  // In the page, as a program has it: axe checks the whole body.
  document.body.append(shownElement);
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  await settle();
  const opened = await TestBed.inject(DocumentRegistry).open(flowchartEditor, {
    model: parseFlowchart(text),
    name: 'Order',
  });
  await settle();
  if (naming) {
    opened.injector.get(Selection).set(['stock']);
    await settle();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
  }
  // What is checked is really there: an axe run over an empty page finds nothing.
  await vi.waitFor(() => expect(document.querySelector(shown)).not.toBeNull(), { timeout: 4000 });
  await settle();
}

describe.each(THEMES)('accessibility of flowcharts, %s theme', (theme) => {
  it.each(VIEWS)(
    'has no axe findings in $name',
    async (view) => {
      await show(view);
      TestBed.inject(Theme).choose(theme);
      await TestBed.inject(ApplicationRef).whenStable();

      expect(document.documentElement.classList.contains('app-dark')).toBe(theme !== 'light');
      expect(await axeFindings()).toEqual([]);
    },
    30_000,
  );
});

describe('WCAG 2.2: 2.5.8 target size of flowcharts', () => {
  it.each(VIEWS)(
    'has targets of at least 24×24 px in $name',
    async (view) => {
      await show(view);

      expect(smallTargets()).toEqual([]);
    },
    30_000,
  );
});
