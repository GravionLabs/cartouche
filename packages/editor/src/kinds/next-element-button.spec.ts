// The "+" beside the selected element, in the three kinds with a flow.
import { ApplicationRef } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { parseFlowchart } from '@gravionlabs/cartouche-flowchart';
import {
  type ActivityDiagram,
  layoutActivityDiagram,
  parseActivityDiagram,
  parseStateDiagram,
} from '@gravionlabs/cartouche-uml';
import { Canvas } from '../canvas/canvas';
import { ViewMode } from '../canvas/view-mode';
import { DocumentRegistry, type OpenDocument } from '../documents/document-registry';
import { provideEditorKinds } from '../documents/editor-kind';
import { Selection } from '../documents/view-state';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { Shell } from '../shell/shell';
import { axeFindings, smallTargets } from '../testing/axe';
import themeCss from '../theme/theme.css' with { loader: 'text' };
import { Theme, type ThemeName } from '../theme/theme';
import { activityDiagramEditor } from './activity/activity-diagram-editor';
import { flowchartEditor } from './flowchart/flowchart-editor';
import { stateDiagramEditor } from './state/state-diagram-editor';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const ACTIVITY = `kind: activity-diagram
version: 1
name: Order
nodes:
  - { id: check, name: Check order }
  - { id: done, type: final }
flows:
  - { id: go, from: check, to: done }
`;
const STATE = `kind: state-diagram
version: 1
name: Order
states:
  - { id: open, name: Open }
  - { id: done, type: final }
`;
const FLOWCHART = `kind: flowchart
version: 1
name: Order
nodes:
  - { id: start, shape: terminator, text: Start }
  - { id: end, shape: terminator, text: End }
lines:
  - { id: go, from: start, to: end }
`;

let fixture: ComponentFixture<Shell>;
let element: HTMLElement;

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 50));
  await TestBed.inject(ApplicationRef).whenStable();
}

/** On a busy machine f-flow takes longer than `settle`. */
const until = (check: () => void) => vi.waitFor(check, { timeout: 4000 });
const canvas = () => fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
const button = () => element.querySelector<HTMLButtonElement>('cx-next-element-button button');

async function show(kind: 'activity' | 'state' | 'flowchart'): Promise<OpenDocument> {
  TestBed.configureTestingModule({
    providers: [
      { provide: HOST, useValue: new MemoryHost() },
      provideEditorKinds(activityDiagramEditor, stateDiagramEditor, flowchartEditor),
    ],
  });
  fixture = TestBed.createComponent(Shell);
  element = fixture.nativeElement;
  document.body.append(element);
  await settle();
  const registry = TestBed.inject(DocumentRegistry);
  const opened = await {
    activity: () =>
      registry.open(activityDiagramEditor, {
        model: parseActivityDiagram(ACTIVITY),
        name: 'Order',
      }),
    state: () =>
      registry.open(stateDiagramEditor, { model: parseStateDiagram(STATE), name: 'Order' }),
    flowchart: () =>
      registry.open(flowchartEditor, { model: parseFlowchart(FLOWCHART), name: 'Order' }),
  }[kind]();
  await settle();
  await until(() => expect(canvas().shown()).toBe(true));
  await settle();
  return opened;
}

async function select(opened: OpenDocument, ...ids: string[]): Promise<void> {
  opened.injector.get(Selection).set(ids);
  await settle();
}

afterEach(() => {
  fixture.destroy();
  element.remove();
});

describe('the "+" of the selected element', () => {
  it.each([
    ['activity', 'check', 'done', 'Add the next node after Check order'],
    ['state', 'open', 'done', 'Add the next state after Open'],
  ] as const)(
    'is in a %s diagram a button for one element, not for an end',
    async (kind, id, end, name) => {
      const opened = await show(kind);
      expect(button()).toBeNull();

      await select(opened, id);
      expect(button()!.getAttribute('aria-label')).toBe(name);
      expect(button()!.tabIndex).toBe(0);

      await select(opened, end);
      expect(button()).toBeNull();
      await select(opened, id, end);
      expect(button()).toBeNull();
    },
  );

  it('is in a flowchart also on a terminator a line leads into', async () => {
    const opened = await show('flowchart');

    await select(opened, 'end');

    expect(button()!.getAttribute('aria-label')).toBe('Add the next node after End');
    await select(opened, 'go');
    expect(button()).toBeNull();
  });

  it.each([
    ['activity', 'check', ['Action', 'Decision', 'Fork', 'End']],
    ['state', 'open', ['State', 'Choice', 'Fork', 'End']],
    [
      'flowchart',
      'start',
      ['Process', 'Decision', 'Terminator', 'Input or output', 'Database', 'Subprocess', 'Circle'],
    ],
  ] as const)(
    'opens in a %s diagram the menu of Shift+N and adds the chosen element',
    async (kind, id, types) => {
      const opened = await show(kind);
      await select(opened, id);
      const before = opened.store.model();
      const entries = () => [...document.querySelectorAll<HTMLElement>('.hx-menu-item')];

      button()!.click();
      await until(() => expect(entries()).not.toEqual([]));
      expect(entries().map((entry) => entry.textContent!.trim())).toEqual(types);
      entries()[0]!.click();
      await settle();

      expect(opened.store.model()).not.toBe(before);
      const added = opened.injector.get(Selection).ids();
      expect(added).not.toEqual([id]);
      opened.store.undo();
      expect(opened.store.model()).toBe(before);
    },
  );

  it('stands right below its element, although the layout also has areas for the lines', async () => {
    const opened = await show('activity');
    await select(opened, 'check');

    const { x, y, width, height } = layoutActivityDiagram(
      opened.store.model() as ActivityDiagram,
    ).elements.get('check')!;
    const below = canvas().toView({ x: x + width / 2, y: y + height });
    // Beside the flow that leaves downwards, past the handle at its end.
    expect(parseFloat(button()!.style.top) - below.y).toBeLessThan(30);
    expect(Math.abs(parseFloat(button()!.style.left) - below.x)).toBeLessThan(60);
  });

  it('is gone in view mode and in a locked document', async () => {
    const opened = await show('activity');
    await select(opened, 'check');

    TestBed.inject(ViewMode).toggle();
    await settle();
    expect(button()).toBeNull();
    TestBed.inject(ViewMode).toggle();
    await settle();
    expect(button()).not.toBeNull();

    vi.spyOn(opened.store, 'locked').mockReturnValue(true);
    await select(opened, 'done');
    await select(opened, 'check');
    expect(button()).toBeNull();
  });

  it('is gone while something is dragged', async () => {
    const opened = await show('activity');
    await select(opened, 'check');
    const pointer = (target: EventTarget, type: string, at: number) =>
      target.dispatchEvent(
        new MouseEvent(type, { bubbles: true, button: 0, clientX: at, clientY: at }),
      );

    pointer(element.querySelector('cx-canvas f-flow')!, 'pointerdown', 10);
    pointer(document, 'pointermove', 200);
    await settle();
    expect(button()).toBeNull();

    pointer(document, 'pointerup', 200);
    await settle();
    await select(opened, 'check');
    expect(button()).not.toBeNull();
  });

  describe.each(['light', 'dark', 'high-contrast'] as readonly ThemeName[])(
    'in the %s theme',
    (theme) => {
      const style = document.createElement('style');
      beforeAll(async () => {
        style.textContent = themeCss;
        document.head.append(style);
      });
      afterAll(() => style.remove());

      it('has no axe findings and is large enough a target', async () => {
        const opened = await show('activity');
        await select(opened, 'check');
        TestBed.inject(Theme).choose(theme);
        await settle();

        expect(button()).not.toBeNull();
        expect(await axeFindings()).toEqual([]);
        expect(smallTargets(element.querySelector('cx-next-element-button')!)).toEqual([]);
      }, 30_000);
    },
  );
});
