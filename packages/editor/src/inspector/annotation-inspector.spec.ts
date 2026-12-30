// The inspector of notes and frames on a kind that exists only here: boxes in a row.
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  type Annotated,
  type Annotation,
  annotationSupport,
  type DiagramKind,
} from '@gravionlabs/cartouche-format';
import { CanvasControls } from '../canvas/canvas-controls';
import { ViewMode } from '../canvas/view-mode';
import { DocumentRegistry } from '../documents/document-registry';
import type { DocumentStore } from '../documents/document-store';
import {
  BoxCanvas,
  BoxInspector,
  type Boxes,
  boxKind,
  BoxListener,
} from '../documents/testing-kind';
import { Selection } from '../documents/view-state';
import { DocumentInspector } from './document-inspector';

type Model = Boxes & Annotated;

const free = annotationSupport<Model>(({ boxes }) => boxes);

const NOTE: Annotation = { id: 'n', type: 'note', text: 'Why', to: 'a' };
const FRAME: Annotation = { id: 'f', type: 'frame', around: ['a', 'b'] };

async function open(annotations: readonly Annotation[] = [NOTE, FRAME], linkedNotesOnly = false) {
  const support = linkedNotesOnly ? { ...free, linkedNotesOnly } : free;
  const kind = { ...(boxKind as unknown as DiagramKind<Model>), annotations: support };
  const document = TestBed.inject(DocumentRegistry).openLoaded(
    { kind, canvas: BoxCanvas, inspector: BoxInspector, providers: [BoxListener] },
    { model: { title: 'T', boxes: ['a', 'b', 'c'], annotations }, name: 'T' },
  );
  // The names come from the searchable texts, as a kind gives them.
  const searchable = () => [{ id: 'a', texts: ['Order', 'other'] }];
  const fixture = TestBed.createComponent(DocumentInspector);
  fixture.componentRef.setInput('document', { ...document, searchable });
  const element: HTMLElement = fixture.nativeElement;
  globalThis.document.body.append(element);
  const settled = () => TestBed.inject(ApplicationRef).whenStable();
  const store = document.store as DocumentStore<Model>;
  const selection = document.injector.get(Selection);

  const find = <E extends Element = HTMLElement>(css: string) => element.querySelector<E>(css)!;
  return {
    store,
    selection,
    element,
    find,
    settled,
    controls: document.injector.get(CanvasControls),
    list: () => store.model().annotations ?? [],
    select: async (...ids: string[]) => {
      selection.set(ids);
      await settled();
    },
    enter: async (css: string, value: string) => {
      const field = find<HTMLInputElement>(css);
      field.value = value;
      field.dispatchEvent(new Event('change', { bubbles: true }));
      await settled();
    },
    options: (css: string) =>
      [...find(css).querySelectorAll('option')].map((o) => o.textContent!.trim()),
    text: () => element.textContent!,
  };
}

describe('AnnotationInspector', () => {
  afterEach(() => (document.body.innerHTML = ''));

  it('takes the place of the inspector of the kind while only notes and frames are selected', async () => {
    const { element, select } = await open();
    const annotation = () => element.querySelector('cx-annotation-inspector');
    for (const ids of [[], ['a'], ['n', 'a']]) {
      await select(...ids);
      expect(annotation()).toBeNull();
      expect(element.querySelector('cx-box-inspector')).not.toBeNull();
    }
    await select('n');
    expect(annotation()).not.toBeNull();
    expect(element.querySelector('cx-box-inspector')).toBeNull();
  });

  it('shows the text of a note and its element, chosen by name', async () => {
    const { find, select, options } = await open();
    await select('n');

    expect(find<HTMLTextAreaElement>('textarea').value).toBe('Why');
    expect(options('[name=to]')).toEqual(['None', 'Order', 'b', 'c']);
    expect(find<HTMLSelectElement>('[name=to]').value).toBe('a');
  });

  it('changes text, element and color of a note, each as one step', async () => {
    const { store, find, select, enter, list, settled } = await open([NOTE]);
    await select('n');

    await enter('textarea', ' two\nlines ');
    await enter('[name=to]', '');
    find('[aria-label=red]').click();
    await settled();

    expect(list()).toStrictEqual([{ id: 'n', type: 'note', text: 'two\nlines', color: 'red' }]);
    store.undo();
    store.undo();
    store.undo();
    expect(list()).toStrictEqual([NOTE]);
    expect(store.canUndo()).toBe(false);
  });

  it('does not take an empty text', async () => {
    const { store, find, select, enter } = await open();
    await select('n');
    await enter('textarea', '  ');

    expect(find<HTMLTextAreaElement>('textarea').value).toBe('Why');
    expect(store.canUndo()).toBe(false);
  });

  it('offers no note without an element where the kind has linked notes only', async () => {
    const { select, options } = await open([NOTE], true);
    await select('n');
    expect(options('[name=to]')).toEqual(['Order', 'b', 'c']);
  });

  it('shows the element a note names that the diagram does not have', async () => {
    const { find, select } = await open([{ ...NOTE, to: 'gone' } as Annotation]);
    await select('n');
    expect(find<HTMLSelectElement>('[name=to]').value).toBe('gone');
  });

  it('names a frame, and takes out and adds its elements, but never the last', async () => {
    const { element, find, select, enter, options, list, settled } = await open([FRAME]);
    await select('f');
    const rows = () =>
      [...element.querySelectorAll('[data-element] span')].map((row) => row.textContent);
    expect(rows()).toEqual(['Order', 'b']);
    expect(options('[name=add]')).toEqual(['Choose…', 'c']);

    await enter('[name=name]', ' Core ');
    await enter('[name=add]', 'c');
    expect(rows()).toEqual(['Order', 'b', 'c']);
    expect(element.querySelector('[name=add]')).toBeNull();

    for (const name of ['Order', 'b']) {
      find(`[aria-label="Take out ${name}"]`).click();
      await settled();
    }
    expect(find<HTMLButtonElement>('[aria-label="Take out c"]').disabled).toBe(true);
    expect(list()).toStrictEqual([{ id: 'f', type: 'frame', name: 'Core', around: ['c'] }]);

    await enter('[name=name]', '');
    expect(list()[0]).not.toHaveProperty('name');
  });

  it('colors several notes and frames in one step', async () => {
    const { store, find, select, list, settled, text } = await open();
    await select('n', 'f');
    expect(text()).toContain('2 notes and frames');

    find('[aria-label=red]').click();
    await settled();

    expect(list().map(({ color }) => color)).toEqual(['red', 'red']);
    store.undo();
    expect(list()).toStrictEqual([NOTE, FRAME]);
  });

  it('deletes what is shown, and not in view mode', async () => {
    const { element, find, select, list, settled } = await open();
    await select('f');
    TestBed.inject(ViewMode).toggle();
    await settled();
    expect(element.querySelector('.danger')).toBeNull();
    TestBed.inject(ViewMode).toggle();
    await settled();

    find('.danger').click();
    expect(list()).toStrictEqual([NOTE]);
  });

  it.each([
    ['n', 'textarea'],
    ['f', '[name=name]'],
  ])('focuses the field of %s when it is asked for', async (id, css) => {
    const { controls, find, select, settled } = await open();
    await select(id);
    controls.wantField(id);
    await settled();

    expect(document.activeElement).toBe(find(css));
    expect(controls.fieldWanted()).toBeNull();
  });
});
