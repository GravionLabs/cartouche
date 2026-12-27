import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  layoutMindMap,
  type MindMap,
  mindMapKind,
  parseMindMap,
} from '@gravionlabs/cartouche-mindmap';
import { Canvas } from '../../canvas/canvas';
import { ViewMode } from '../../canvas/view-mode';
import { DocumentFindings } from '../../documents/findings';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { DocumentFiles } from '../../shell/document-files';
import { Shell } from '../../shell/shell';
import { mindMapEditor } from './mindmap-editor';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const SAMPLE = `kind: mindmap
version: 1
name: Release
root:
  id: release
  text: Release
  children:
    - id: docs
      text: Docs
      color: blue
      children:
        - id: guide
          text: Guide
    - id: tests
      text: Tests
`;

describe('mind map editor', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let registry: DocumentRegistry;
  let host: MemoryHost;

  beforeEach(async () => {
    host = new MemoryHost();
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: host }, provideEditorKinds(mindMapEditor)],
    });
    registry = TestBed.inject(DocumentRegistry);
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    await settle();
  });

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  /** On a busy machine f-flow takes longer than `settle`; before that it takes no input. */
  const until = (check: () => void) => vi.waitFor(check, { timeout: 4000 });
  async function drawn(): Promise<void> {
    await settle();
    await until(() => expect(canvas()['rendered']()).toBe(true));
    await settle();
  }
  async function open(model: MindMap = parseMindMap(SAMPLE)): Promise<OpenDocument> {
    const document = await registry.open(mindMapEditor, { model, name: 'Release' });
    await drawn();
    return document;
  }
  const canvas = () => fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
  const model = (document: OpenDocument) => document.store.model() as MindMap;
  const node = (id: string) => element.querySelector<HTMLElement>(`.f-node[data-cx-id="${id}"]`)!;
  const field = () => element.querySelector<HTMLTextAreaElement>('cx-mindmap-canvas textarea');
  const bar = () =>
    [...element.querySelectorAll<HTMLElement>('.topic-bar button')].map((b) => b.dataset['add']);
  const select = async (document: OpenDocument, ...ids: string[]) => {
    document.injector.get(Selection).set(ids);
    await settle();
  };
  const add = async (which: 'child' | 'sibling') => {
    element.querySelector<HTMLButtonElement>(`.topic-bar [data-add="${which}"]`)!.click();
    await until(() => expect(field()).not.toBeNull());
    await settle();
  };
  const type = async (text: string, key = 'Enter') => {
    const input = field()!;
    input.value = text;
    input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await settle();
  };
  const press = async (key: string) => {
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    );
    await settle();
  };
  const deletion = (document: OpenDocument) => document.commands.find((c) => c.id === 'delete')!;
  const offered = (document: OpenDocument) => deletion(document).enabled?.();

  it('loads its components only when a document is made, without a layout menu', async () => {
    const module = await mindMapEditor.load();
    const { id, label, filePatterns } = module.kind;

    expect(mindMapEditor).toMatchObject({ id, label, filePatterns });
    expect(module.kind).toBe(mindMapKind);
    expect(module).not.toHaveProperty('layout');
  });

  it('offers a new mind map, saved under a name with the ending of its kind', async () => {
    await registry.create(mindMapEditor);
    await drawn();
    const name = registry.active()!.store.name();

    expect(element.querySelectorAll('.f-node')).toHaveLength(1);
    await TestBed.inject(DocumentFiles).save(registry.active());

    expect(host.readFile(`${name}.mindmap.yaml`)).toContain('kind: mindmap');
  });

  it('opens a file without changing it, and saves it as it is', async () => {
    host.writeFile('release.mindmap.yaml', SAMPLE);
    host.pickNext('release.mindmap.yaml');

    await TestBed.inject(DocumentFiles).open();
    await drawn();

    const document = registry.active()!;
    expect(document.store.dirty()).toBe(false);
    expect(model(document)).toEqual(parseMindMap(SAMPLE));
  });

  it('shows what the SVG shows, where the layout puts it, all but the root draggable', async () => {
    await open();
    const layout = layoutMindMap(parseMindMap(SAMPLE));

    for (const [id, { x, y, width }] of layout.elements) {
      const shown = canvas()
        .nodes()
        .find((n) => n.id === id)!;
      expect(shown.position).toEqual({ x, y });
      expect(shown.draggable).toBe(id !== 'release');
      expect(node(id).querySelector<HTMLElement>('.topic-card')!.style.width).toBe(`${width}px`);
    }
    expect(node('docs').textContent?.trim()).toBe('Docs');
    expect(
      node('guide').querySelector<HTMLElement>('.topic-card')!.style.getPropertyValue('--accent'),
    ).toBe('var(--h-blue-500)');
    const lines = canvas().connections();
    expect(lines.map((l) => [l.sourceId, l.targetId])).toEqual([
      ['release', 'docs'],
      ['docs', 'guide'],
      ['release', 'tests'],
    ]);
    expect(lines.every((l) => l.unselectable && l.fixedEnds)).toBe(true);
    expect(lines[1]!.color).toBe('var(--h-blue-500)');
    const drawnLines = [...element.querySelectorAll<HTMLElement>('f-connection.cx-routed')];
    expect(drawnLines.map((l) => l.style.getPropertyValue('--cx-line-color'))).toContain(
      'var(--h-blue-500)',
    );
    // A line cannot be selected, so it cannot be deleted either.
    expect(element.querySelector('f-connection[data-cx-id]')).toBeNull();
  });

  it('adds a child to the selected node, selected and in renaming, as one undo step', async () => {
    const document = await open();
    await select(document, 'tests');

    await add('child');

    const added = model(document).root.children[1]!.children[0]!;
    expect(document.injector.get(Selection).ids()).toEqual([added.id]);
    expect(field()!.value).toBe('Topic');
    await type('Browser tests');
    expect(model(document).root.children[1]!.children[0]!.text).toBe('Browser tests');
    document.store.undo();
    expect(model(document)).toEqual(parseMindMap(SAMPLE));
  });

  it('adds a sibling right after the selected node; the root gets none', async () => {
    const document = await open();
    await select(document, 'release');
    expect(bar()).toEqual(['child']);

    await select(document, 'docs');
    expect(bar()).toEqual(['child', 'sibling']);
    await add('sibling');
    await type('Site');

    expect(model(document).root.children.map((c) => c.text)).toEqual(['Docs', 'Site', 'Tests']);
  });

  it('renames a node in place; Escape and a blank text keep the name', async () => {
    const document = await open();
    await select(document, 'docs');

    await press('F2');
    expect(field()!.value).toBe('Docs');
    await type('Manual');
    expect(model(document).root.children[0]!.text).toBe('Manual');

    await press('F2');
    await type('Nothing', 'Escape');
    await press('F2');
    await type('   ');

    expect(model(document).root.children[0]!.text).toBe('Manual');
    expect(field()).toBeNull();
  });

  it('changes nothing when a field is left as it was', async () => {
    const text = SAMPLE.replace('text: Docs', 'text: "Docs \\r\\nand more "');
    const document = await open(parseMindMap(text));
    await select(document, 'docs');

    await press('F2');
    field()!.blur();
    await settle();

    expect(model(document)).toEqual(parseMindMap(text));
    expect(document.store.dirty()).toBe(false);
  });

  it('deletes a node with its branch, and never the root', async () => {
    const document = await open();
    await select(document, 'release');
    expect(offered(document)).toBe(false);
    canvas().deleteRequested.emit(['release']);
    await settle();
    expect(model(document)).toEqual(parseMindMap(SAMPLE));
    expect(element.textContent).toContain('The central topic cannot be deleted');

    await select(document, 'docs');
    expect(offered(document)).toBe(true);
    deletion(document).run();
    await settle();

    expect(model(document).root.children.map((c) => c.id)).toEqual(['tests']);
    expect(node('guide')).toBeNull();
    expect(selected(document)).toEqual(['release']);
    expect(spoken()).toBe('Removed Docs and 1 below it. Release selected.');
    document.store.undo();
    expect(model(document)).toEqual(parseMindMap(SAMPLE));
  });

  it('shows no bar in view mode', async () => {
    const document = await open();
    await select(document, 'docs');
    expect(bar()).toHaveLength(2);

    TestBed.inject(ViewMode).toggle();
    await settle();

    expect(bar()).toEqual([]);
  });

  it('has the card with name and description and lists problems', async () => {
    const document = await open(parseMindMap(SAMPLE.replace('text: Tests', 'text: "Docs"')));
    const module = await mindMapEditor.load();

    expect(module).toHaveProperty('details');
    expect(element.querySelector('cx-diagram-details')).not.toBeNull();
    expect([...document.injector.get(DocumentFindings).marks().keys()]).toEqual(['tests']);
  });

  const flow = () => element.querySelector<HTMLElement>('f-flow')!;
  const selected = (document: OpenDocument) => document.injector.get(Selection).ids();
  const spoken = () =>
    element.querySelector('cx-mindmap-canvas .announcement')!.textContent!.trim();
  /** A key pressed in the diagram, or on `target`; whether the diagram has taken it. */
  const key = async (name: string, init: KeyboardEventInit = {}, target: HTMLElement = flow()) => {
    const event = new KeyboardEvent('keydown', {
      key: name,
      bubbles: true,
      cancelable: true,
      ...init,
    });
    target.dispatchEvent(event);
    await settle();
    return event.defaultPrevented;
  };
  const typed = () => until(() => expect(field()).not.toBeNull());

  it('adds a sibling with Enter and a child with Tab, each in renaming', async () => {
    const document = await open();
    await select(document, 'docs');

    expect(await key('Enter')).toBe(true);
    await typed();
    expect(field()!.value).toBe('Topic');
    expect(spoken()).toBe('Topic added beside Docs. Type its name, then press Enter.');
    await type('Site');
    expect(model(document).root.children.map((c) => c.text)).toEqual(['Docs', 'Site', 'Tests']);
    expect(field()).toBeNull();
    expect(spoken()).toBe('Named Site');

    expect(await key('Tab')).toBe(true);
    await typed();
    await type('Pages');
    expect(model(document).root.children[1]!.children.map((c) => c.text)).toEqual(['Pages']);
    await until(() =>
      expect(flow().getAttribute('aria-activedescendant')).toBe(node(selected(document)[0]!).id),
    );
  });

  it('adds a child of the central topic with Enter', async () => {
    const document = await open();
    await select(document, 'release');

    await key('Enter');
    await typed();
    await type('Site');

    expect(model(document).root.children.map((c) => c.text)).toEqual(['Docs', 'Tests', 'Site']);
  });

  it.each([
    ['Enter', 'docs'],
    ['Tab', 'guide'],
  ])('removes the node %s added when Escape leaves it unnamed', async (press, from) => {
    const document = await open();
    await select(document, from);
    await key(press);
    await typed();

    await type('Topic', 'Escape');

    expect(model(document)).toEqual(parseMindMap(SAMPLE));
    expect(selected(document)).toEqual([from]);
    expect(field()).toBeNull();
    expect(document.store.canUndo()).toBe(false);
    expect(document.store.canRedo()).toBe(false);
    expect(document.store.dirty()).toBe(false);
    expect(spoken()).toMatch(/^New topic removed\. .+ selected\.$/);
  });

  it('keeps a node that has its name when Escape ends a later renaming', async () => {
    const document = await open();
    await select(document, 'docs');
    await key('Enter');
    await typed();
    await type('Site');

    await press('F2');
    await type('Other', 'Escape');

    expect(model(document).root.children.map((c) => c.text)).toEqual(['Docs', 'Site', 'Tests']);
  });

  it('adds nothing for a held key', async () => {
    const document = await open();
    await select(document, 'docs');

    expect(await key('Tab', { repeat: true })).toBe(true);
    expect(await key('Enter', { repeat: true })).toBe(true);

    expect(model(document)).toEqual(parseMindMap(SAMPLE));
  });

  it('leaves Tab to the browser without one selected node, and Escape deselects', async () => {
    const document = await open();
    expect(await key('Tab')).toBe(false);
    await select(document, 'docs', 'tests');
    expect(await key('Tab')).toBe(false);

    await select(document, 'docs');
    expect(await key('Tab', { shiftKey: true })).toBe(false);
    // Not from outside the diagram either.
    expect(await key('Tab', {}, window.document.body)).toBe(false);
    await key('Escape');
    await until(() => expect(selected(document)).toEqual([]));

    expect(await key('Tab')).toBe(false);
    expect(model(document)).toEqual(parseMindMap(SAMPLE));
  });

  it('leaves Tab to the browser in view mode, where nothing is added', async () => {
    const document = await open();
    await select(document, 'docs');
    TestBed.inject(ViewMode).toggle();
    await settle();

    expect(await key('Tab')).toBe(false);
    await key('Enter');
    expect(model(document)).toEqual(parseMindMap(SAMPLE));
    await key('ArrowRight');
    expect(selected(document)).toEqual(['guide']);
  });

  // Docs lies right of the central topic, Tests left of it.
  it.each([
    ['release', 'ArrowRight', 'docs'],
    ['release', 'ArrowLeft', 'tests'],
    ['release', 'ArrowDown', 'release'],
    ['docs', 'ArrowLeft', 'release'],
    ['docs', 'ArrowRight', 'guide'],
    ['docs', 'ArrowDown', 'docs'],
    ['guide', 'ArrowLeft', 'docs'],
    ['guide', 'ArrowRight', 'guide'],
    ['tests', 'ArrowRight', 'release'],
    ['tests', 'ArrowLeft', 'tests'],
  ])('goes from %s with %s to %s', async (from, arrow, to) => {
    const document = await open();
    await select(document, from);

    expect(await key(arrow)).toBe(true);

    expect(selected(document)).toEqual([to]);
  });

  it('goes up and down among the siblings on the same side, and tells where', async () => {
    const texts = ['a', 'b', 'c', 'd'];
    const children = texts.map((id) => `    - id: ${id}\n      text: ${id}\n`).join('');
    const document = await open(
      parseMindMap(SAMPLE.slice(0, SAMPLE.indexOf('  children:')) + `  children:\n${children}`),
    );
    await select(document, 'a');

    await key('ArrowDown');
    expect(selected(document)).toEqual(['b']);
    expect(spoken()).toBe('Topic b');
    // c and d are on the left.
    await key('ArrowDown');
    expect(selected(document)).toEqual(['b']);
    await key('ArrowUp');
    expect(selected(document)).toEqual(['a']);
    await select(document, 'd');
    await key('ArrowUp');
    expect(selected(document)).toEqual(['c']);
  });

  it('deletes with Delete and selects the sibling above the last one, else the parent', async () => {
    const document = await open();
    await select(document, 'docs');
    await key('Tab');
    await typed();
    await type('Site');

    await key('Delete');
    expect(selected(document)).toEqual(['guide']);
    expect(spoken()).toBe('Removed Site. Guide selected.');

    await key('Delete');
    expect(selected(document)).toEqual(['docs']);
    expect(model(document)).toEqual(parseMindMap(SAMPLE.replace(/      children:\n.*\n.*\n/, '')));
  });

  it('deletes what an arrow has just selected, with Delete right after it', async () => {
    const document = await open();
    await select(document, 'docs');
    const flow = element.querySelector<HTMLElement>('f-flow')!;

    // Both keys before the canvas has had a turn to follow the selection.
    for (const key of ['ArrowRight', 'Delete']) {
      flow.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    }
    await settle();

    expect(model(document)).toEqual(parseMindMap(SAMPLE.replace(/      children:\n.*\n.*\n/, '')));
    expect(selected(document)).toEqual(['docs']);
  });

  const shape = ({ id, children }: MindMap['root']): string =>
    children.length > 0 ? `${id}(${children.map(shape).join(' ')})` : id;
  const START = 'release(docs(guide) tests)';
  const middle = (document: OpenDocument, id: string) => {
    const { x, y, width, height } = layoutMindMap(model(document)).elements.get(id)!;
    return { x: x + width / 2, y: y + height / 2 };
  };
  const drag = async (ids: string[], at: { x: number; y: number }) => {
    canvas().draggedOver.emit({ ids, at });
    await settle();
  };
  const marked = () =>
    [...element.querySelectorAll('.topic-card[class*="drop-"]')].map((card) => [
      card.closest('.f-node')!.getAttribute('data-cx-id'),
      [...card.classList].find((name) => name.startsWith('drop-')),
    ]);
  /** What the canvas reports when the pointer lets go. */
  const drop = async (ids: string[], at: { x: number; y: number }) => {
    canvas().draggedOver.emit(undefined);
    canvas().moved.emit(ids.map((id) => ({ id, position: at, at })));
    await settle();
  };

  it('takes what lies below a dragged topic along', async () => {
    await open();
    const parents = Object.fromEntries(
      canvas()
        .nodes()
        .map((n) => [n.id, n.parentId]),
    );

    expect(parents).toEqual({
      release: undefined,
      docs: undefined,
      guide: 'docs',
      tests: undefined,
    });
  });

  it('marks where a dragged topic would go, and moves it there as one undo step', async () => {
    const document = await open();
    const target = middle(document, 'tests');

    await drag(['docs'], target);
    expect(marked()).toEqual([['tests', 'drop-on']]);
    await drop(['docs', 'guide'], target);

    expect(marked()).toEqual([]);
    expect(shape(model(document).root)).toBe('release(tests(docs(guide)))');
    expect(selected(document)).toEqual(['docs']);
    expect(spoken()).toBe('Docs moved to place 1 of 1 below Tests');
    document.store.undo();
    expect(model(document)).toEqual(parseMindMap(SAMPLE));
    expect(document.store.canUndo()).toBe(false);
  });

  it('marks the sibling a topic is put before', async () => {
    const document = await open();
    const { x, y, width } = layoutMindMap(model(document)).elements.get('guide')!;
    const at = { x: x + width / 2, y: y - 2 };

    await drag(['tests'], at);
    expect(marked()).toEqual([['guide', 'drop-before']]);
    await drop(['tests'], at);

    expect(shape(model(document).root)).toBe('release(docs(tests guide))');
  });

  it.each([
    ['its own branch', ['docs'], 'guide'],
    ['the central topic itself', ['release'], 'tests'],
    ['several branches', ['docs', 'tests'], 'release'],
  ])('changes nothing for %s', async (_, ids, onto) => {
    const document = await open();
    const at = middle(document, onto);
    const putBack = vi.spyOn(canvas(), 'putBack');

    await drag(ids, at);
    expect(marked()).toEqual([]);
    await drop(ids, at);

    expect(shape(model(document).root)).toBe(START);
    expect(document.store.canUndo()).toBe(false);
    expect(putBack).toHaveBeenCalled();
  });

  it('puts a topic back that is dropped nowhere', async () => {
    const document = await open();
    const putBack = vi.spyOn(canvas(), 'putBack');

    await drop(['docs'], { x: 5000, y: 5000 });

    expect(shape(model(document).root)).toBe(START);
    expect(putBack).toHaveBeenCalled();
  });

  it('drags nothing in a locked document', async () => {
    const document = await open();
    vi.spyOn(document.store, 'locked').mockReturnValue(true);
    await drag(['docs'], middle(document, 'tests'));

    expect(marked()).toEqual([]);
  });

  it('picks no topic up with Space', async () => {
    const document = await open();
    const moved = vi.fn<() => void>();
    canvas().moved.subscribe(moved);
    await select(document, 'docs');
    flow().focus();

    await key(' ');
    flow().dispatchEvent(new KeyboardEvent('keyup', { key: ' ' }));
    for (const name of ['ArrowDown', ' ']) await key(name);

    expect(moved).not.toHaveBeenCalled();
    expect(model(document)).toEqual(parseMindMap(SAMPLE));
  });

  // Docs lies right of the central topic, Tests left of it.
  it.each([
    ['tests', 'ArrowUp', 'release(tests docs(guide))', 'Tests moved to place 1 of 2 below Release'],
    ['docs', 'ArrowDown', 'release(tests docs(guide))', 'Docs moved to place 2 of 2 below Release'],
    [
      'guide',
      'ArrowLeft',
      'release(docs guide tests)',
      'Guide moved to place 2 of 3 below Release',
    ],
  ])('moves %s with Alt and %s, and says so', async (id, arrow, after, said) => {
    const document = await open();
    await select(document, id);

    expect(await key(arrow, { altKey: true, code: arrow })).toBe(true);

    expect(shape(model(document).root)).toBe(after);
    expect(selected(document)).toEqual([id]);
    expect(spoken()).toBe(said);
    document.store.undo();
    expect(model(document)).toEqual(parseMindMap(SAMPLE));
  });

  it.each([
    ['docs', 'ArrowUp', 'Docs cannot move up'],
    ['docs', 'ArrowRight', 'Docs cannot move a level in'],
    ['docs', 'ArrowLeft', 'Docs cannot move a level out'],
    ['release', 'ArrowUp', 'The central topic is not moved'],
  ])('says why %s stays with Alt and %s', async (id, arrow, said) => {
    const document = await open();
    await select(document, id);

    expect(await key(arrow, { altKey: true, code: arrow })).toBe(true);

    expect(model(document)).toEqual(parseMindMap(SAMPLE));
    expect(spoken()).toBe(said);
  });

  it('moves with Alt and an arrow also in view mode', async () => {
    const document = await open();
    await select(document, 'tests');
    TestBed.inject(ViewMode).toggle();
    await settle();

    await key('ArrowUp', { altKey: true, code: 'ArrowUp' });

    expect(shape(model(document).root)).toBe('release(tests docs(guide))');
  });
});
