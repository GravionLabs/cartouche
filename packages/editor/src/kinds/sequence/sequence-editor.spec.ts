import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  layoutSequenceDiagram,
  parseSequenceDiagram,
  sequenceDiagramKind,
  type SequenceDiagram,
} from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import type { OpenDocument } from '../../documents/document-registry';
import { DocumentRegistry } from '../../documents/document-registry';
import type { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { removeElements } from './edits';
import { sequenceEditor } from './index';
import { SAMPLE } from './testing';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

describe('sequence diagram editor', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let open: OpenDocument;

  it('repeats id, label and file patterns of its kind, which is loaded with the editor', async () => {
    const { kind } = await sequenceEditor.load();
    const { id, label, filePatterns } = sequenceEditor;

    expect(kind).toBe(sequenceDiagramKind);
    expect({ id, label, filePatterns }).toEqual({
      id: kind.id,
      label: kind.label,
      filePatterns: kind.filePatterns,
    });
  });
  let store: DocumentStore<SequenceDiagram>;

  beforeEach(() =>
    TestBed.configureTestingModule({ providers: [{ provide: HOST, useValue: new MemoryHost() }] }),
  );

  async function show(model = parseSequenceDiagram(SAMPLE)): Promise<void> {
    open = await TestBed.inject(DocumentRegistry).open(sequenceEditor, { model, name: 'Sample' });
    store = open.store as DocumentStore<SequenceDiagram>;
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    await fixture.whenStable();
  }

  const all = (selector: string) => [...element.querySelectorAll<HTMLElement>(selector)];
  const labels = () => all('.f-node').map((node) => node.getAttribute('aria-label'));
  const canvas = () => fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
  const button = () => element.querySelector<HTMLButtonElement>('[data-action="delete"]')!;
  const participants = () => store.model().participants.map((p) => p.id);
  const flow = () => element.querySelector<HTMLElement>('f-flow')!;
  async function press(key: string, shiftKey = false): Promise<void> {
    flow().dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true }));
    await fixture.whenStable();
  }

  it('shows heads, lifelines, activations and a connection for each message', async () => {
    await show();

    expect(all('.cx-seq-participant .name').map((e) => e.textContent)).toEqual([
      'Alice',
      'Bob',
      'Carl',
    ]);
    expect(all('.lifeline')).toHaveLength(3);
    expect(all('.activation')).toHaveLength(1);
    expect(all('.cross')).toHaveLength(1);
    expect(all('f-connection')).toHaveLength(5);
    expect(all('f-connection.cx-dashed')).toHaveLength(1);
    expect(all('.cx-seq-message .cx-port')).toHaveLength(10);
    expect(all('f-minimap')).toHaveLength(1);
  });

  it('puts a cross at the end of a destroy arrow, also in a branch', async () => {
    const model = parseSequenceDiagram(
      SAMPLE.replace(
        'text: store\n            kind: sync',
        'text: store\n            kind: destroy',
      ),
    );
    await show(model);
    const { routes, elements, lifelines } = layoutSequenceDiagram(model);
    const end = routes.get('other')!.at(-1)!.y;
    expect(end).toBeLessThan(lifelines.get('c')!.bottom);

    const crosses = canvas()
      .nodes()
      .flatMap((node) => ('crosses' in node ? [{ id: node.id, at: node.crosses }] : []))
      .filter(({ at }) => (at as number[]).length > 0);
    expect(crosses).toEqual([
      { id: 'a', at: [routes.get('last')!.at(-1)!.y - elements.get('a')!.y] },
      { id: 'c', at: [end - elements.get('c')!.y] },
    ]);
    expect(all('.cross')).toHaveLength(2);
  });

  it('gives every node a handle to drag it by', async () => {
    await show();

    expect(all('.f-node.f-drag-handle')).toHaveLength(all('.f-node').length);
  });

  it('draws a message to oneself as a loop beside its text', async () => {
    await show();
    const self = canvas().connections()[1]!;

    expect(self).toMatchObject({ route: 'segment', sides: { source: 'right', target: 'right' } });
    expect(self.offset).toBeGreaterThan(0);
    expect(all('.text.beside').map((e) => e.textContent)).toEqual(['think']);
  });

  it('names every element for screen readers', async () => {
    await show();

    expect(labels()).toContain('Actor Alice, participant 1 of 3');
    expect(labels()).toContain('Message 1 of 5: hello, synchronous message from Alice to Bob');
    expect(flow().getAttribute('role')).toBe('application');
  });

  it('marks a message with findings, on its node and in its name', async () => {
    // A message to the participant that `last` has destroyed.
    await show(
      parseSequenceDiagram(
        `${SAMPLE}  - id: late\n    from: b\n    to: a\n    text: hi\n    kind: sync\n`,
      ),
    );

    const marked = all('.f-node[data-severity]');
    expect(marked.map((node) => node.getAttribute('data-severity'))).toEqual(['error']);
    expect(marked[0]!.getAttribute('aria-label')).toBe(
      'Message 6 of 6: hi, synchronous message from Bob to Alice, 1 error',
    );
  });

  it('says that there are no participants', async () => {
    await show(sequenceDiagramKind.create('Empty'));

    expect(element.textContent).toContain('This sequence diagram has no participants yet.');
  });

  it('puts participants in another order as one undo step', async () => {
    await show();
    const x = (id: string) => sequenceDiagramKind.layout(store.model()).elements.get(id)!.x;

    canvas().moved.emit([{ id: 'a', position: { x: x('c') + 10, y: 0 } }]);
    await fixture.whenStable();

    expect(participants()).toEqual(['b', 'c', 'a']);
    store.undo();
    expect(participants()).toEqual(['a', 'b', 'c']);
    expect(store.canUndo()).toBe(false);
  });

  it('puts a node that changed nothing back to its place', async () => {
    await show();
    const before = canvas().nodes()[0]!.position;

    canvas().moved.emit([{ id: 'a', position: { x: before.x + 3, y: before.y + 50 } }]);
    await fixture.whenStable();

    expect(store.canUndo()).toBe(false);
    expect(canvas().nodes()[0]!.position).toEqual(before);
    expect(canvas().nodes()[0]!.position).not.toBe(before);
  });

  it('deletes the selection with the toolbar, as one undo step', async () => {
    await show();
    expect(button().getAttribute('aria-disabled')).toBe('true');

    open.injector.get(Selection).set(['b', 'last']);
    await fixture.whenStable();
    button().click();
    await fixture.whenStable();

    expect(participants()).toEqual(['a', 'c']);
    expect(open.injector.get(Selection).ids()).toEqual([]);
    store.undo();
    expect(participants()).toEqual(['a', 'b', 'c']);
    expect(store.canUndo()).toBe(false);
  });

  it('offers delete only while a selected element is in the diagram', async () => {
    await show();
    open.injector.get(Selection).set(['last']);
    await fixture.whenStable();
    expect(button().getAttribute('aria-disabled')).not.toBe('true');

    // Removed elsewhere, as in the source panel: the selection keeps the id.
    store.apply((model) => removeElements(model, ['last']));
    await fixture.whenStable();

    expect(open.injector.get(Selection).ids()).toEqual(['last']);
    expect(button().getAttribute('aria-disabled')).toBe('true');
  });

  it('selects with the arrows and deletes from the keyboard', async () => {
    await show();

    await press('Home');
    expect(open.injector.get(Selection).ids()).toEqual(['a']);
    await press('Delete');

    expect(participants()).toEqual(['b', 'c']);
  });
});
