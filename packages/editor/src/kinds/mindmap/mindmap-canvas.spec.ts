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

  it('shows what the SVG shows, where the layout puts it, and moves no node', async () => {
    await open();
    const layout = layoutMindMap(parseMindMap(SAMPLE));

    for (const [id, { x, y, width }] of layout.elements) {
      const shown = canvas()
        .nodes()
        .find((n) => n.id === id)!;
      expect(shown.position).toEqual({ x, y });
      expect(shown.draggable).toBe(false);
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
    expect(document.injector.get(Selection).ids()).toEqual([]);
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
});
