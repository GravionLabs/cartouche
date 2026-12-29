import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  type ActivityDiagram,
  layoutActivityDiagram,
  parseActivityDiagram,
} from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import { GridPreference } from '../../canvas/grid-preference';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { activityDiagramEditor } from './activity-diagram-editor';
import { ACTIVITY_SHORTCUTS } from './activity-shortcuts';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const SAMPLE = `kind: activity-diagram
version: 1
name: Order
nodes:
  - { id: check, name: Check, description: look at the stock, position: { x: 200, y: 40 } }
  - { id: paid, type: decision, name: Paid?, position: { x: 260, y: 200 } }
  - { id: ship, name: Ship, position: { x: 600, y: 320 } }
  - { id: start, type: initial, position: { x: 40, y: 40 } }
flows:
  - { id: begin, from: start, to: check }
  - { id: then, from: check, to: paid }
  - { id: yes, from: paid, to: ship, guard: settled }
`;

describe('activity diagram editor with the keyboard', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let registry: DocumentRegistry;
  let document_: OpenDocument;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(activityDiagramEditor),
      ],
    });
    registry = TestBed.inject(DocumentRegistry);
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    // The focus and the keys of the document only work in a page.
    document.body.appendChild(element);
    await settle();
    document_ = await registry.open(activityDiagramEditor, {
      model: parseActivityDiagram(SAMPLE),
      name: 'Order',
    });
    await settle();
    const canvas = fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
    await rendered(canvas);
    await settle();
    flow().focus();
  });

  afterEach(() => element.remove());

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  /** On a busy machine f-flow takes longer than `settle`; before that it takes no input. */
  const rendered = (canvas: Canvas) =>
    vi.waitFor(() => expect(canvas['rendered']()).toBe(true), { timeout: 4000 });
  const flow = () => element.querySelector<HTMLElement>('f-flow')!;
  const press = async (key: string, init: KeyboardEventInit = {}, on: Element = flow()) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    on.dispatchEvent(event);
    await settle();
    return event.defaultPrevented;
  };
  /** As the browser sends it; `text` is what the clipboard holds. */
  const clipboard = async (type: 'copy' | 'cut' | 'paste', text = '') => {
    let data = text;
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', {
      value: { getData: () => data, setData: (_: string, value: string) => (data = value) },
    });
    document.body.dispatchEvent(event);
    await settle();
    return data;
  };
  const alt = (key: string) => press(key, { altKey: true, code: key });
  const model = () => document_.store.model() as ActivityDiagram;
  const ids = () => model().nodes.map((n) => n.id);
  const selection = () => document_.injector.get(Selection);
  const select = async (...chosen: string[]) => {
    selection().set(chosen);
    await settle();
  };
  const rect = (id: string) => layoutActivityDiagram(model()).elements.get(id)!;
  const field = () => element.querySelector<HTMLTextAreaElement>('textarea.rename')!;
  const said = () => element.querySelector('cx-activity-canvas [role=status]')!.textContent?.trim();
  const canvasSaid = () =>
    [...document.body.querySelectorAll(':scope > [aria-live]')].map((e) => e.textContent).join('');
  /** The field of a new action opens some frames later, after the flow has sorted it in. */
  const naming = () => vi.waitFor(() => expect(document.activeElement).toBe(field() ?? 'field'));
  const type = async (name: string, key = 'Enter') => {
    field().value = name;
    await press(key, {}, field());
  };

  it('adds the next action and its flow with N, named in the same undo step', async () => {
    const before = model();
    await select('ship');

    await press('n');
    await naming();

    const added = model().nodes.at(-1)!;
    expect(added).toMatchObject({ type: 'action', name: 'Action' });
    expect(rect(added.id).y).toBeGreaterThanOrEqual(rect('ship').y + rect('ship').height);
    expect(model().flows.at(-1)).toMatchObject({ from: 'ship', to: added.id });
    expect(said()).toBe('Action added after Ship. Type its name, then press Enter.');

    await type('Close');

    expect(model().nodes.at(-1)!.name).toBe('Close');
    expect(said()).toBe('Named Close');
    expect(document.activeElement).toBe(flow());
    expect(selection().ids()).toEqual([added.id]);
    document_.store.undo();
    expect(model()).toBe(before);
    expect(document_.store.canUndo()).toBe(false);
  });

  it('adds a node without a line with N on an end, and says so', async () => {
    document_.store.apply((current) => {
      const diagram = current as ActivityDiagram;
      return { ...diagram, nodes: [...diagram.nodes, { id: 'done', type: 'final' }] };
    });
    await select('done');

    await press('n');
    await naming();

    expect(model().nodes.at(-1)).toMatchObject({ type: 'action' });
    expect(model().flows).toHaveLength(3);
    expect(said()).toBe(
      'Action added beside End, without a line: nothing leads out of an end. ' +
        'Type its name, then press Enter.',
    );
  });

  it('adds beside a node without a name, and covers no node', async () => {
    await select('start');
    await press('n');
    await naming();
    await type('Other', 'Escape');

    const added = model().nodes.at(-1)!;
    expect(added.name).toBe('Action');
    const a = rect(added.id);
    for (const { id } of model().nodes.slice(0, -1)) {
      const b = rect(id);
      expect(
        a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height,
      ).toBe(false);
    }
  });

  it('adds nothing with N without one selected node, in a field or when locked', async () => {
    const before = model();
    for (const chosen of [[], ['then'], ['check', 'ship']]) {
      await select(...chosen);
      await press('n');
    }
    await select('ship');
    await press('F2');
    await press('n', {}, field());
    await press('Escape', {}, field());
    const unlock = document_.store.lock();
    await press('n');
    unlock();

    expect(model()).toBe(before);
  });

  it('draws a flow with C and Enter, and announces it', async () => {
    await select('ship');

    await press('c');
    expect(canvasSaid()).toContain('target');
    await press('Enter');

    expect(model().flows).toHaveLength(4);
    const added = model().flows.at(-1)!;
    expect(added).toMatchObject({ from: 'ship', to: 'check' });
    expect(selection().ids()).toEqual([added.id]);
    expect(said()).toBe('Flow from Ship to Check added');
  });

  it('takes the guard of a flow drawn with C out of a decision at once', async () => {
    await select('paid');

    await press('c');
    await press('Enter');
    await naming();

    expect(field().getAttribute('aria-label')).toBe('Guard');
  });

  it('copies nodes with the flows between them, and pastes them under new ids', async () => {
    await select('check', 'paid');

    const text = await clipboard('copy');
    expect(said()).toBe('Copied 2 nodes');
    expect(text).toContain('kind: activity-diagram');
    await clipboard('paste', text);

    expect(ids()).toEqual(['check', 'paid', 'ship', 'start', 'check-2', 'paid-2']);
    expect(model().flows.at(-1)).toMatchObject({ from: 'check-2', to: 'paid-2' });
    expect(selection().ids()).toEqual(['check-2', 'paid-2', model().flows.at(-1)!.id]);
    expect(said()).toBe('Pasted 2 nodes');
    document_.store.undo();
    expect(ids()).toEqual(['check', 'paid', 'ship', 'start']);
  });

  it('cuts and duplicates nodes', async () => {
    await select('ship');
    expect(await press('d', { ctrlKey: true })).toBe(true);
    expect(ids()).toEqual(['check', 'paid', 'ship', 'start', 'ship-2']);
    expect(said()).toBe('Duplicated 1 node');

    await select('paid', 'ship');
    const text = await clipboard('cut');
    expect(ids()).toEqual(['check', 'start', 'ship-2']);
    expect(model().flows.map((f) => f.id)).toEqual(['begin']);
    expect(said()).toBe('Cut 2 nodes');
    await clipboard('paste', text);
    expect(ids()).toEqual(['check', 'start', 'ship-2', 'paid', 'ship']);
    expect(model().flows.at(-1)).toMatchObject({ from: 'paid', to: 'ship', guard: 'settled' });
  });

  it('says why a diagram of another kind is not pasted', async () => {
    const before = model();

    await clipboard('paste', 'kind: class-diagram\nversion: 1\nname: Other\n');

    expect(model()).toBe(before);
    expect(document_.store.notice()).toContain('Nothing was pasted.');
  });

  it('aligns and distributes nodes from the layout menu', async () => {
    const menu = async (item: string) => {
      element.querySelector<HTMLElement>('[data-action=layout]')!.click();
      await settle();
      [...element.querySelectorAll<HTMLElement>('cx-layout-menu [role^=menuitem]')]
        .find((e) => e.textContent!.trim() === item)!
        .click();
      await settle();
    };
    await select('check', 'ship');
    await menu('Align top');
    expect(rect('ship').y).toBe(rect('check').y);

    await select('start', 'check', 'ship');
    await menu('Distribute across');
    const gap = (a: string, b: string) => rect(b).x - rect(a).x - rect(a).width;
    expect(Math.abs(gap('start', 'check') - gap('check', 'ship'))).toBeLessThanOrEqual(1);
  });

  it.each([
    ['che', 'check'],
    ['stock', 'check'],
    ['paid?', 'paid'],
    ['settled', 'yes'],
  ])('finds "%s"', async (query, id) => {
    element.querySelector<HTMLElement>('[data-action=find]')!.click();
    await settle();
    const input = element.querySelector<HTMLInputElement>('cx-find input')!;
    input.value = query;
    input.dispatchEvent(new Event('input'));
    await settle();
    await press('Enter', {}, input);

    expect(selection().ids()).toEqual([id]);
  });

  it('finds the nodes of a lane by its name', async () => {
    document_.store.apply(() => ({
      ...model(),
      lanes: [{ id: 'depot', name: 'Warehouse' }],
      nodes: model().nodes.map((n) => (n.id === 'ship' ? { ...n, lane: 'depot' } : n)),
    }));
    await settle();
    element.querySelector<HTMLElement>('[data-action=find]')!.click();
    await settle();
    const input = element.querySelector<HTMLInputElement>('cx-find input')!;
    input.value = 'wareh';
    input.dispatchEvent(new Event('input'));
    await settle();
    await press('Enter', {}, input);

    expect(selection().ids()).toEqual(['ship']);
  });

  const step = () => TestBed.inject(GridPreference).gap();
  const corners = (...chosen: string[]) => chosen.map((id) => [rect(id).x, rect(id).y]);

  it('moves the selected nodes with Alt and an arrow, each press its own step of undo', async () => {
    const before = model();
    const moved = ['check', 'ship'];
    const from = corners(...moved);
    const by = (x: number) => from.map(([left, top]) => [left! + x, top]);
    await select('check', 'ship');

    await alt('ArrowRight');
    const once = model();
    expect(corners(...moved)).toEqual(by(step()));
    expect(said()).toBe('2 nodes moved right');

    await alt('ArrowRight');
    expect(corners(...moved)).toEqual(by(2 * step()));

    document_.store.undo();
    expect(model()).toBe(once);
    document_.store.undo();
    expect(model()).toBe(before);
  });

  it('moves one of the nodes up, down and left, and names it', async () => {
    const [[x, y]] = corners('ship') as [[number, number]];
    await select('ship');

    await alt('ArrowDown');
    expect(corners('ship')).toEqual([[x, y + step()]]);
    expect(said()).toBe('Ship moved down');
    await alt('ArrowLeft');
    expect(corners('ship')).toEqual([[x - step(), y + step()]]);
    await alt('ArrowUp');
    expect(corners('ship')).toEqual([[x - step(), y]]);
    expect(said()).toBe('Ship moved up');
  });

  it('moves nothing with Alt and an arrow without a selection or when locked', async () => {
    const before = model();
    await alt('ArrowRight');
    await select('then');
    await alt('ArrowRight');
    await select('ship');
    const unlock = document_.store.lock();
    await alt('ArrowRight');
    unlock();

    expect(model()).toBe(before);
    expect(said()).toBe('');
  });

  it('gives a node the lane it is moved into with Alt and an arrow, and says it', async () => {
    // A lane with a fixed place, and Check with its middle just left of it.
    const x = Math.round(500 - rect('check').width / 2 - step() / 2);
    document_.store.apply(() => ({
      ...model(),
      lanes: [{ id: 'office', name: 'Office' }],
      laneSpans: { lanes: [{ start: 500, end: 900 }] },
      nodes: model().nodes.map((n) => {
        if (n.id === 'ship') return { ...n, lane: 'office' };
        return n.id === 'check' ? { ...n, position: { x, y: 40 } } : n;
      }),
    }));
    await settle();
    await select('check');
    const lane = () => model().nodes.find((n) => n.id === 'check')!.lane;
    expect(lane()).toBeUndefined();

    await alt('ArrowRight');

    expect(lane()).toBe('office');
    expect(said()).toBe('Check moved into lane Office');
  });

  it('lists the shortcuts of activity diagrams with the shared ones', async () => {
    await press('?');

    const names = [...element.querySelectorAll('cx-shortcuts-dialog td')].map((e) => e.textContent);
    expect(names).toEqual(
      expect.arrayContaining([
        'Select the nearest element',
        ...ACTIVITY_SHORTCUTS.map((s) => s.name),
      ]),
    );
    expect(names.join()).not.toContain('class');
  });
});
