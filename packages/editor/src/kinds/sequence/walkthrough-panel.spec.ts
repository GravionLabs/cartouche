import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { parseSequenceDiagram, type SequenceDiagram } from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import { type OpenDocument, DocumentRegistry } from '../../documents/document-registry';
import type { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { TestingProgram } from '../../shell/testing-program';
import { axeFindings } from '../../testing/axe';
import { sequenceEditor } from './index';
import { SAMPLE } from './testing';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

describe('walkthrough of a sequence diagram', () => {
  let fixture: ComponentFixture<TestingProgram>;
  let element: HTMLElement;
  let open: OpenDocument;
  let store: DocumentStore<SequenceDiagram>;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [{ provide: HOST, useValue: new MemoryHost() }] });
    const model = parseSequenceDiagram(SAMPLE);
    open = await TestBed.inject(DocumentRegistry).open(sequenceEditor, { model, name: 'Sample' });
    store = open.store as DocumentStore<SequenceDiagram>;
    fixture = TestBed.createComponent(TestingProgram);
    element = fixture.nativeElement;
    document.body.append(element);
    await fixture.whenStable();
  });
  afterEach(() => element.remove());

  const find = <T extends HTMLElement = HTMLElement>(selector: string) =>
    element.querySelector<T>(selector)!;
  const all = (selector: string) => [...element.querySelectorAll<HTMLElement>(selector)];
  const panel = () => element.querySelector('cx-walkthrough-panel');
  const said = () => find('cx-walkthrough-panel [role="status"]').textContent!.replace(/\s+/g, ' ');
  const canvas = () => fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
  const current = () =>
    all('.cx-seq-message.cx-walk-current .text').map((e) => e.textContent!.trim());
  const later = () => all('.cx-seq-message.cx-walk-later .text').map((e) => e.textContent!.trim());
  const click = async (selector: string) => {
    find(selector).click();
    await fixture.whenStable();
  };
  const press = async (key: string, target: Element = document.body) => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await fixture.whenStable();
  };
  const start = () => click('[data-action="walkthrough"]');

  it('starts with the button, at the first message, and ends with Escape', async () => {
    const before = store.model();

    await start();

    expect(said()).toContain('Message 1');
    expect(said()).toContain('hello');
    expect(said()).toContain('synchronous message from Alice to Bob');
    expect(
      element.querySelector('cx-sequence-inspector cx-inspector-frame .kind')?.textContent,
    ).toBe('Walkthrough');

    await press('Escape');

    expect(panel()).toBeNull();
    expect(all('.cx-walk-later, .cx-walk-current')).toEqual([]);
    expect(store.locked()).toBe(false);
    expect(store.model()).toBe(before);
  });

  it('shows the number of the message at the start of its text', async () => {
    store.apply((model) => ({ ...model, numbered: true }));
    await start();
    await click('[data-walk="next"]');

    expect(find('cx-walkthrough-panel .step .text').textContent).toBe('2. think');
  });

  it('shows in the bar that it runs, and ends with that button', async () => {
    const button = () => find('cx-view-actions [data-action="walkthrough"]');
    expect(element.querySelector('cx-editor-toolbar [data-action="walkthrough"]')).toBeNull();
    expect(button().textContent?.trim()).toBe('Walkthrough');
    expect(button().getAttribute('aria-pressed')).toBe('false');

    await start();

    expect(button().getAttribute('aria-pressed')).toBe('true');
    expect(button().getAttribute('aria-disabled')).toBeNull();

    await start();

    expect(panel()).toBeNull();
    expect(button().getAttribute('aria-pressed')).toBe('false');
    expect(store.locked()).toBe(false);
  });

  it('highlights the current message and its participants, and fades later ones', async () => {
    await start();
    await click('[data-walk="next"]');

    expect(current()).toEqual(['think']);
    expect(all('.cx-seq-participant.cx-walk-current .name').map((e) => e.textContent)).toEqual([
      'Bob',
    ]);
    expect(later()).toEqual(['ok', 'store', 'gone']);
    expect(all('f-connection.cx-current')).toHaveLength(1);
    expect(all('f-connection.cx-faded')).toHaveLength(3);
    expect(all('.f-group.cx-walk-later')).toHaveLength(1);
  });

  it('brings the current message into view', async () => {
    const reveal = vi.spyOn(canvas(), 'revealWhenDrawn');

    await start();
    await press('ArrowRight');

    expect(reveal).toHaveBeenCalledTimes(2);
    expect(reveal.mock.lastCall![1]).toBe(true);
  });

  it('goes next, back, to the start and to the end with the arrow keys and buttons', async () => {
    await start();

    await press('ArrowRight');
    expect(current()).toEqual(['think']);
    await press('ArrowLeft');
    expect(current()).toEqual(['hello']);
    await press('ArrowDown');
    expect(current()).toEqual(['think']);
    await press('ArrowUp');
    expect(current()).toEqual(['hello']);
    await click('[data-walk="end"]');
    expect(current()).toEqual(['think']);
    await click('[data-walk="back"]');
    expect(current()).toEqual(['hello']);
    await click('[data-walk="next"]');
    await click('[data-walk="start"]');
    expect(current()).toEqual(['hello']);
    await click('[data-walk="exit"]');
    expect(panel()).toBeNull();
  });

  it('asks for the branch of an alt, and again after going back before it', async () => {
    await start();
    await press('ArrowRight');

    expect(said()).toContain('Choose a branch');
    expect(all('[data-branch]').map((e) => e.textContent!.trim())).toEqual(['[yes]', '[no]']);
    // The arrow leads to the choice instead of past it.
    await press('ArrowRight');
    expect(document.activeElement).toBe(find('[data-branch]'));

    all('[data-branch]')[1]!.click();
    await fixture.whenStable();

    expect(current()).toEqual(['store']);
    expect(said()).toContain('Message 3 of 4');
    expect(said()).toContain('alt [no]');
    // The branch not taken stays faded.
    expect(later()).toEqual(['ok', 'gone']);

    await press('ArrowRight');
    expect(current()).toEqual(['gone']);
    expect(said()).toContain('This is the end.');

    await press('ArrowLeft');
    await press('ArrowLeft');
    expect(current()).toEqual(['think']);
    expect(all('[data-branch]')).toHaveLength(2);
  });

  it('goes through a critical, then offers its options and to go on without one', async () => {
    store.takeOver(
      parseSequenceDiagram(`kind: sequence-diagram
version: 1
name: Critical
participants:
  - { id: a, name: Alice, kind: actor }
  - { id: b, name: Bob, kind: participant }
messages:
  - fragment: critical
    messages:
      - { id: try, from: a, to: b, text: connect, kind: sync }
    else:
      - label: timeout
        messages:
          - { id: retry, from: a, to: b, text: retry, kind: sync }
      - messages: []
  - { id: after, from: a, to: b, text: done, kind: sync }
`),
    );
    await fixture.whenStable();
    await start();

    expect(current()).toEqual(['connect']);
    expect(said()).toContain('Choose an option of the critical fragment');
    expect(all('[data-branch]').map((e) => e.textContent!.trim())).toEqual([
      'No option',
      '[timeout]',
      'Option 2',
    ]);

    all('[data-branch]')[0]!.click();
    await fixture.whenStable();
    expect(current()).toEqual(['done']);
    // An option not taken stays faded.
    expect(later()).toEqual(['retry']);

    await press('ArrowLeft');
    all('[data-branch]')[1]!.click();
    await fixture.whenStable();
    expect(current()).toEqual(['retry']);
    expect(said()).toContain('critical [timeout]');
  });

  it.each([
    ['at the end of the diagram', ''],
    [
      'before another alt',
      `  - fragment: alt
    label: left
    messages:
      - { id: left, from: a, to: b, text: left, kind: sync }
    else:
      - label: right
        messages: []
`,
    ],
  ])('keeps the choice of an empty branch on going to the end, %s', async (_, after) => {
    store.takeOver(
      parseSequenceDiagram(`kind: sequence-diagram
version: 1
name: Empty branch
participants:
  - { id: a, name: Alice, kind: actor }
  - { id: b, name: Bob, kind: participant }
messages:
  - { id: first, from: a, to: b, text: hello, kind: sync }
  - fragment: alt
    label: yes
    messages:
      - { id: ok, from: a, to: b, text: ok, kind: sync }
    else:
      - label: no
        messages: []
${after}`),
    );
    await fixture.whenStable();
    await start();
    all('[data-branch]')[1]!.click();
    await fixture.whenStable();
    const offered = () => all('[data-branch]').map((e) => e.textContent!.trim());
    const before = offered();

    await press('End');
    await press('ArrowDown');

    expect(offered()).toEqual(before);
    expect(current()).toEqual(['hello']);
    expect(said()).toContain(after ? 'Choose a branch' : 'This is the end.');
  });

  it('edits nothing meanwhile', async () => {
    store.apply((model) => ({ ...model, name: 'Changed' }));
    await fixture.whenStable();
    const model = store.model();

    await start();

    open.injector.get(Selection).set(['first']);
    await press('Delete', find('f-flow'));
    await press('F2', find('f-flow'));
    store.apply((other) => ({ ...other, name: 'Other' }));
    store.undo();
    canvas().deleteRequested.emit(['first']);
    canvas().moved.emit([{ id: 'a', position: { x: 2000, y: 0 } }]);
    await fixture.whenStable();

    expect(store.model()).toBe(model);
    expect(store.canUndo()).toBe(false);
    expect(element.querySelector('.plus, .lifeline-hit, .rename, .actions')).toBeNull();
    expect(
      canvas()
        .nodes()
        .every((node) => node.draggable === false),
    ).toBe(true);
    expect(find('cx-diagram-details').hasAttribute('inert')).toBe(true);
    for (const id of ['add-participant', 'delete', 'undo']) {
      expect(find(`[data-action="${id}"]`).getAttribute('aria-disabled')).toBe('true');
    }

    await press('Escape');
    expect(store.canUndo()).toBe(true);
  });

  it('keeps its step across a change of the tab', async () => {
    const errors = vi.spyOn(console, 'error');
    await start();
    await press('ArrowRight');
    const registry = TestBed.inject(DocumentRegistry);

    await registry.create(sequenceEditor);
    await fixture.whenStable();
    expect(panel()).toBeNull();
    registry.activate(open.id);
    await fixture.whenStable();

    expect(current()).toEqual(['think']);
    expect(said()).toContain('think');
    expect(errors).not.toHaveBeenCalled();
  });

  it('ends when the document is changed outside the editor', async () => {
    await start();

    store.takeOver({ ...store.model(), name: 'Changed outside' });
    await fixture.whenStable();

    expect(store.model().name).toBe('Changed outside');
    expect(panel()).toBeNull();
    expect(store.locked()).toBe(false);
  });

  it('cannot start in a diagram without messages', async () => {
    store.apply((model) => ({ ...model, messages: [] }));
    await fixture.whenStable();

    await start();

    expect(panel()).toBeNull();
    expect(find('[data-action="walkthrough"]').getAttribute('aria-disabled')).toBe('true');
  });

  it('has no accessibility findings', async () => {
    await start();
    await press('ArrowRight');

    expect(await axeFindings(find('.inspector'))).toEqual([]);
  });
});
