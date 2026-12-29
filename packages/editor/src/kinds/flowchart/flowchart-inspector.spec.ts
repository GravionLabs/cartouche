// The inspector of flowcharts, and grouping with the keys and the commands.
import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { type Flowchart, parseFlowchart } from '@gravionlabs/cartouche-flowchart';
import { Canvas } from '../../canvas/canvas';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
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
    style: dotted
  - id: save
    from: stock
    to: store
    arrow: both
  - id: near
    from: store
    to: ship
`;

describe('flowchart inspector', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let document_: OpenDocument;

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  const canvas = () => fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(flowchartEditor),
      ],
    });
    const registry = TestBed.inject(DocumentRegistry);
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    await settle();
    document_ = await registry.open(flowchartEditor, {
      model: parseFlowchart(SAMPLE),
      name: 'Order',
    });
    await settle();
    await vi.waitFor(
      () => {
        if (!canvas()['rendered']()) throw new Error('not drawn');
      },
      { timeout: 4000 },
    );
    await settle();
  });

  const model = () => document_.store.model() as Flowchart;
  const node = (id: string) => model().nodes.find((n) => n.id === id)!;
  const line = (id: string) => model().lines.find((l) => l.id === id)!;
  const selection = () => document_.injector.get(Selection);
  const select = async (...ids: string[]) => {
    selection().set(ids);
    await settle();
  };
  const inspector = () => element.querySelector<HTMLElement>('cx-flowchart-inspector')!;
  const control = <T extends Element>(name: string) =>
    inspector().querySelector<T & HTMLInputElement>(`[name="${name}"]`)!;
  const change = async (name: string, value: string) => {
    const field = control(name);
    field.value = value;
    field.dispatchEvent(new Event('change'));
    await settle();
  };
  const click = async (selector: string) => {
    element.querySelector<HTMLElement>(selector)!.click();
    await settle();
  };
  /** The change made last is all that one undo takes back. */
  function expectOneStep(before: Flowchart): void {
    expect(model()).not.toBe(before);
    document_.store.undo();
    expect(model()).toBe(before);
    document_.store.redo();
  }

  it('edits the text, shape, group and color of a node, each as one undo step', async () => {
    await select('stock');

    let before = model();
    await change('text', ' On stock? ');
    expect(node('stock').text).toBe('On stock?');
    expectOneStep(before);

    before = model();
    await change('shape', 'circle');
    expect(node('stock').shape).toBe('circle');
    expectOneStep(before);

    before = model();
    await change('parent', 'ship');
    // The line from the node into the group would then join the group with what is in it.
    expect(node('stock').parent).toBe('ship');
    expectOneStep(before);

    before = model();
    await click('cx-flowchart-inspector [aria-label="green"]');
    expect(node('stock').color).toBe('green');
    expectOneStep(before);
  });

  it('gives an emptied text of a node back and changes nothing', async () => {
    await select('stock');
    const before = model();

    await change('text', '  ');

    expect(model()).toBe(before);
    expect(control('text').value).toBe('In stock?');
  });

  it('does not offer a group that a line would join with what lies in it', async () => {
    // `near` leads from the store to the group.
    await select('store');

    expect([...control<HTMLSelectElement>('parent').options].map((o) => o.value)).toEqual(['']);
  });

  it('edits the text, style and arrow of a line', async () => {
    await select('yes');

    await change('line-text', 'yes, today');
    expect(line('yes').text).toBe('yes, today');
    await change('line-text', '');
    expect(line('yes')).not.toHaveProperty('text');
    await change('style', 'thick');
    expect(line('yes').style).toBe('thick');
    await change('style', 'solid');
    expect(line('yes')).not.toHaveProperty('style');
    await change('arrow', 'none');
    expect(line('yes').arrow).toBe('none');
    const before = model();
    await change('arrow', 'end');
    expect(line('yes')).not.toHaveProperty('arrow');
    expectOneStep(before);
  });

  it('edits several nodes at once and leaves mixed fields that are not touched', async () => {
    await select('stock', 'store');
    let before = model();
    expect(control('text').placeholder).toBe('Mixed');
    await change('text', '');
    expect(model()).toBe(before);

    await change('text', 'Check');
    expect([node('stock').text, node('store').text]).toEqual(['Check', 'Check']);
    expectOneStep(before);

    before = model();
    await change('shape', 'subprocess');
    expect([node('stock').shape, node('store').shape]).toEqual(['subprocess', 'subprocess']);
    expectOneStep(before);

    before = model();
    await click('cx-flowchart-inspector [aria-label="green"]');
    expect([node('stock').color, node('store').color]).toEqual(['green', 'green']);
    expectOneStep(before);
  });

  it('puts several nodes into a group at once', async () => {
    await select('stock', 'pack');
    const before = model();

    control<HTMLSelectElement>('parent').value = 'ship';
    await click('[data-action="move-into"]');

    expect([node('stock').parent, node('pack').parent]).toEqual(['ship', 'ship']);
    expectOneStep(before);
  });

  it('edits several lines at once', async () => {
    await select('yes', 'save');
    let before = model();
    await change('line-text', '');
    expect(model()).toBe(before);

    await change('line-text', 'ok');
    expect([line('yes').text, line('save').text]).toEqual(['ok', 'ok']);
    expectOneStep(before);

    before = model();
    await change('style', 'thick');
    expect([line('yes').style, line('save').style]).toEqual(['thick', 'thick']);
    expectOneStep(before);

    before = model();
    await change('arrow', 'none');
    expect([line('yes').arrow, line('save').arrow]).toEqual(['none', 'none']);
    expectOneStep(before);
  });

  it('groups the selected nodes, names and colors the group and takes it apart', async () => {
    await select('stock', 'store');
    let before = model();

    await click('[data-action="group-selection"]');
    const group = model().nodes.at(-1)!;
    expect(group).toMatchObject({ type: 'group', text: 'Group' });
    expect([node('stock').parent, node('store').parent]).toEqual([group.id, group.id]);
    expect(selection().ids()).toEqual([group.id]);
    expectOneStep(before);

    await select(group.id);
    await change('text', 'Office');
    await click('cx-flowchart-inspector [aria-label="red"]');
    expect(node(group.id)).toMatchObject({ text: 'Office', color: 'red' });
    expect(control('shape')).toBeNull();

    before = model();
    await click('[data-action="ungroup-selection"]');
    expect(model().nodes.map((n) => n.id)).not.toContain(group.id);
    expect(node('stock')).not.toHaveProperty('parent');
    expect(selection().ids()).toEqual(['stock', 'store']);
    expectOneStep(before);
  });

  it('groups with Mod+G and takes apart with Mod+Shift+G', async () => {
    await select('stock', 'store');
    const press = async (shiftKey: boolean) => {
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: shiftKey ? 'G' : 'g',
          code: 'KeyG',
          ctrlKey: true,
          shiftKey,
          bubbles: true,
          cancelable: true,
        }),
      );
      await settle();
    };

    await press(false);
    expect(model().nodes).toHaveLength(5);
    await press(true);
    expect(model().nodes).toHaveLength(4);
  });

  it('offers group and ungroup as commands where they can be done', async () => {
    const command = (id: string) => document_.commands.find((c) => c.id === id)!;
    await select('yes');
    expect(command('group').enabled!()).toBe(false);
    expect(command('ungroup').enabled!()).toBe(false);

    await select('ship');
    expect(command('ungroup').enabled!()).toBe(true);
    command('ungroup').run();
    await settle();

    expect(model().nodes.map((n) => n.id)).toEqual(['stock', 'store', 'pack']);
    // The lines of the group are gone with it.
    expect(model().lines.map((l) => l.id)).toEqual(['yes', 'save']);
  });
});
