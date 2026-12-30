// The shared commands for notes and frames on a kind that exists only here: boxes in a row.
import { inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  type Annotated,
  type AnnotationSupport,
  type Annotation,
  annotationSupport,
  type DiagramKind,
  type Rect,
} from '@gravionlabs/cartouche-format';
import type { Canvas } from '../canvas/canvas';
import { CanvasControls } from '../canvas/canvas-controls';
import { ViewMode } from '../canvas/view-mode';
import { deleteWithAnnotations, moveWithNotes } from './annotation-commands';
import { DocumentRegistry, type OpenDocument } from './document-registry';
import { DocumentStore } from './document-store';
import type { CommandContribution, DiagramEditorModule } from './editor-kind';
import { type Boxes, BoxCanvas, boxKind, BoxInspector, BoxListener } from './testing-kind';
import { Selection } from './view-state';

type Model = Boxes & Annotated;

const free = annotationSupport<Model>(({ boxes }) => boxes);
const NOTE_SIZE = { width: 40, height: 20 };

const kindWith = (support: AnnotationSupport<Model>): DiagramKind<Model> => ({
  ...(boxKind as unknown as DiagramKind<Model>),
  annotations: support,
  layout: (model) => {
    const { bounds, elements } = boxKind.layout(model);
    const notes = new Map<string, Rect>();
    for (const annotation of support.list(model)) {
      if (annotation.type !== 'note') continue;
      notes.set(annotation.id, { ...(annotation.position ?? { x: 0, y: 500 }), ...NOTE_SIZE });
    }
    const annotations = { frames: new Map(), notes, lines: new Map() };
    return { bounds, elements: new Map([...elements, ...notes]), annotations };
  },
});

const without = (model: Model, ids: readonly string[]): Model =>
  model.boxes.some((id) => ids.includes(id))
    ? { ...model, boxes: model.boxes.filter((id) => !ids.includes(id)) }
    : model;

/** Deletes boxes, but never the box `root`. */
const ownCommands = (): readonly CommandContribution[] => {
  const store = inject<DocumentStore<Model>>(DocumentStore);
  const selection = inject(Selection);
  const command = { icon: '', group: 'edit' as const };
  return [
    { ...command, id: 'add-box', label: 'Add box', run: () => {} },
    {
      ...command,
      id: 'delete',
      label: 'Delete',
      run: () => {
        const before = store.model();
        store.apply((model) =>
          without(
            model,
            selection.ids().filter((id) => id !== 'root'),
          ),
        );
        if (store.model() !== before) selection.clear();
      },
    },
    { ...command, id: 'last', label: 'Last', group: 'bar', run: () => {} },
  ];
};

const NOTE: Annotation = { id: 'n', type: 'note', text: 'Why', to: 'a' };
const FRAME: Annotation = { id: 'f', type: 'frame', around: ['a', 'b'] };

function open(
  annotations: readonly Annotation[] = [],
  support: AnnotationSupport<Model> = free,
  boxes = ['a', 'b', 'c'],
) {
  const module: DiagramEditorModule<Model> = {
    kind: kindWith(support),
    canvas: BoxCanvas,
    inspector: BoxInspector,
    providers: [BoxListener],
    commands: ownCommands,
  };
  const model: Model = support.replace({ title: 'T', boxes }, annotations);
  const document = TestBed.inject(DocumentRegistry).openLoaded(module, { model, name: 'T' });
  return tools(document);
}

function tools(document: OpenDocument) {
  const store = document.store as DocumentStore<Model>;
  const selection = document.injector.get(Selection);
  const command = (id: string) => document.commands.find((one) => one.id === id)!;
  return {
    document,
    store,
    selection,
    command,
    reason: (id: string) => command(id).disabledReason?.(),
    enabled: (id: string) => command(id).enabled?.() ?? true,
    select: (...ids: string[]) => selection.set(ids),
    list: () => store.model().annotations ?? [],
    /** Puts a canvas in place that looks at `middle`; the rectangles it was asked to show. */
    look: (middle: { x: number; y: number }) => {
      const revealed: Rect[] = [];
      document.injector.get(CanvasControls).register({
        viewMiddle: () => middle,
        places: () => store.kind.layout(store.model()).elements,
        revealWhenDrawn: (rect: Rect) => revealed.push(rect),
      } as unknown as Canvas);
      return revealed;
    },
  };
}

describe('the commands for notes and frames', () => {
  it('stand before "Delete" of the kind, and only where the kind has them', () => {
    const ids = ({ commands }: OpenDocument) => commands.map(({ id }) => id);
    expect(ids(open().document)).toEqual([
      'add-box',
      'add-note',
      'add-frame',
      'add-to-frame',
      'delete',
      'last',
    ]);

    const plain = TestBed.inject(DocumentRegistry).openLoaded(
      { kind: boxKind, canvas: BoxCanvas, inspector: BoxInspector, providers: [BoxListener] },
      { model: boxKind.create('T'), name: 'T' },
    );
    expect(plain.commands).toEqual([]);
  });

  it('adds a note to the selected element, selects and shows it, as one step', () => {
    const { store, selection, command, select, list, look } = open();
    const revealed = look({ x: 900, y: 900 });
    const before = store.model();
    select('b');

    command('add-note').run();

    expect(list()).toStrictEqual([{ id: 'note-1', type: 'note', text: 'Note', to: 'b' }]);
    expect(selection.ids()).toEqual(['note-1']);
    expect(revealed).toEqual([{ x: 0, y: 500, ...NOTE_SIZE }]);
    store.undo();
    expect(store.model()).toBe(before);
  });

  it('adds a free note in the middle of the view, the next one beside it', () => {
    const { store, command, select, list, look } = open();
    look({ x: 100, y: 200 });

    command('add-note').run();
    expect(list()).toStrictEqual([
      { id: 'note-1', type: 'note', text: 'Note', position: { x: 80, y: 190 } },
    ]);

    // The first one is selected, which is no element to lead to.
    command('add-note').run();
    const [first, second] = [...store.kind.layout(store.model()).annotations!.notes.values()];
    expect(list()[1]).not.toHaveProperty('to');
    expect(
      Math.abs(first!.x - second!.x) >= NOTE_SIZE.width ||
        Math.abs(first!.y - second!.y) >= NOTE_SIZE.height,
    ).toBe(true);

    // Nor is there one element with two selected.
    select('a', 'b');
    command('add-note').run();
    expect(list()[2]).not.toHaveProperty('to');
  });

  it('adds a free note at the place of the menu, on the grid with a gap', () => {
    const { command, list, look } = open();
    look({ x: 0, y: 0 });
    command('add-note').run({ at: { x: 503, y: 407 }, gap: 20, added: () => {} });
    expect(list()).toMatchObject([{ position: { x: 490, y: 390 } }]);
  });

  it('leaves the place of a free note to the layout without a canvas', () => {
    const { command, list } = open();
    command('add-note').run();
    expect(list()).toStrictEqual([{ id: 'note-1', type: 'note', text: 'Note' }]);
  });

  it('adds a frame around the selected elements and needs one', () => {
    const { selection, command, enabled, reason, select, list } = open([NOTE]);
    for (const ids of [[], ['n']]) {
      select(...ids);
      expect(enabled('add-frame')).toBe(false);
      expect(reason('add-frame')).toBe('needs a selected element');
      command('add-frame').run();
      expect(list()).toEqual([NOTE]);
    }

    select('c', 'n', 'a');
    expect(enabled('add-frame')).toBe(true);
    command('add-frame').run();
    expect(list()).toStrictEqual([NOTE, { id: 'frame-1', type: 'frame', around: ['c', 'a'] }]);
    expect(selection.ids()).toEqual(['frame-1']);
  });

  it('adds the selected elements to the selected frame, as one step', () => {
    const { store, command, select, enabled, list } = open([FRAME, NOTE]);
    const before = store.model();
    select('f', 'c', 'a', 'n');
    expect(enabled('add-to-frame')).toBe(true);

    command('add-to-frame').run();

    expect(list()[0]).toStrictEqual({ id: 'f', type: 'frame', around: ['a', 'b', 'c'] });
    expect(enabled('add-to-frame')).toBe(false);
    store.undo();
    expect(store.model()).toBe(before);
  });

  it.each<[string, readonly string[]]>([
    ['without a frame', ['c']],
    ['with a frame alone', ['f']],
    ['with elements the frame has', ['f', 'a']],
    ['with two frames', ['f', 'g', 'c']],
  ])('adds nothing to a frame %s', (_, ids) => {
    const { store, command, select, enabled, reason } = open([
      FRAME,
      { id: 'g', type: 'frame', around: ['a'] },
    ]);
    const before = store.model();
    select(...ids);

    expect(enabled('add-to-frame')).toBe(false);
    expect(reason('add-to-frame')).toBe('needs a frame and an element outside it');
    command('add-to-frame').run();
    expect(store.model()).toBe(before);
  });

  it('adds nothing to a frame in view mode', () => {
    const { store, command, select, enabled } = open([FRAME]);
    const before = store.model();
    select('f', 'c');
    TestBed.inject(ViewMode).toggle();

    expect(enabled('add-to-frame')).toBe(false);
    command('add-to-frame').run();
    expect(store.model()).toBe(before);
  });

  it('adds only linked notes where the kind has no others, and says what it needs', () => {
    const { command, enabled, reason, select, list } = open([], { ...free, linkedNotesOnly: true });
    expect(command('add-note').label).toBe('Add linked note');
    for (const ids of [[], ['a', 'b']]) {
      select(...ids);
      expect(enabled('add-note')).toBe(false);
      expect(reason('add-note')).toBe('needs one selected element');
      command('add-note').run();
      expect(list()).toEqual([]);
    }

    select('a');
    expect(enabled('add-note')).toBe(true);
    command('add-note').run();
    expect(list()).toStrictEqual([{ id: 'note-1', type: 'note', text: 'Note', to: 'a' }]);
  });
});

describe('deleting notes and frames', () => {
  it('takes them alone and leaves the elements', () => {
    const { store, selection, command, enabled, select } = open([NOTE, FRAME]);
    const before = store.model();
    select('n', 'f');
    expect(enabled('delete')).toBe(true);

    command('delete').run();

    expect(store.model()).toStrictEqual({ title: 'T', boxes: ['a', 'b', 'c'] });
    expect(selection.ids()).toEqual([]);
    store.undo();
    expect(store.model()).toBe(before);
    expect(store.canUndo()).toBe(false);
  });

  it('takes them together with elements in one step', () => {
    const other: Annotation = { id: 'm', type: 'note', text: 'Else', to: 'b' };
    const { store, command, select } = open([NOTE, FRAME, other]);
    const before = store.model();
    select('b', 'n');

    command('delete').run();

    expect(store.model()).toStrictEqual({
      title: 'T',
      boxes: ['a', 'c'],
      annotations: [
        { id: 'f', type: 'frame', around: ['a'] },
        { id: 'm', type: 'note', text: 'Else' },
      ],
    });
    store.undo();
    expect(store.model()).toBe(before);
    expect(store.canUndo()).toBe(false);
  });

  it('is a step of its own when the kind keeps the selected element', () => {
    const { store, selection, command, select } = open([NOTE], free, ['root', 'a']);
    store.apply((model) => ({ ...model, title: 'Changed' }));
    select('root', 'n');

    command('delete').run();

    expect(store.model()).toStrictEqual({ title: 'Changed', boxes: ['root', 'a'] });
    expect(selection.ids()).toEqual(['root']);
    store.undo();
    expect(store.model()).toMatchObject({ title: 'Changed', annotations: [NOTE] });
  });

  it('hands the kind only elements when the canvas asks', () => {
    const { store, selection } = open([NOTE]);
    const viewMode = TestBed.inject(ViewMode);
    const asked: (readonly string[])[] = [];
    const own = (ids: readonly string[]) => asked.push(ids);
    const editing = { store: store as unknown as DocumentStore, selection, viewMode };

    deleteWithAnnotations(editing, ['a', 'b'], own);
    deleteWithAnnotations(editing, ['a', 'n'], own);
    expect(asked).toEqual([['a', 'b'], ['a']]);
    expect(store.model().annotations).toBeUndefined();
  });
});

describe('moving notes with elements', () => {
  const moves = [{ id: 'n', position: { x: 30, y: 40 } }];
  const placed = { ...NOTE, position: { x: 30, y: 40 } };

  it('is one undo step, whether the kind moves something or not', () => {
    for (const change of [(m: Model) => ({ ...m, boxes: ['b', 'a', 'c'] }), (m: Model) => m]) {
      const { store, list } = open([NOTE, FRAME]);
      const before = store.model();

      moveWithNotes(store as unknown as DocumentStore, moves, () => store.apply(change));

      expect(list()).toStrictEqual([placed, FRAME]);
      expect(store.model().boxes).toEqual(change(before).boxes);
      store.undo();
      expect(store.model()).toBe(before);
      expect(store.canUndo()).toBe(false);
    }
  });

  it('changes nothing in a locked document', () => {
    const { store } = open([NOTE]);
    const before = store.model();
    store.lock();
    moveWithNotes(store as unknown as DocumentStore, moves, () => {});
    expect(store.model()).toBe(before);
  });
});

describe('laying out anew', () => {
  const placed: Annotation = { ...NOTE, position: { x: 30, y: 40 } } as Annotation;

  /** The kind has something to clear while there is a box `placed`. */
  function openWithLayout(annotations: readonly Annotation[], boxes: string[]) {
    const module: DiagramEditorModule<Model> = {
      kind: kindWith(free),
      canvas: BoxCanvas,
      inspector: BoxInspector,
      providers: [BoxListener],
      layout: () => {
        const store = inject<DocumentStore<Model>>(DocumentStore);
        return {
          direction: signal('top-bottom' as const),
          spacing: signal('normal' as const),
          arranged: signal(false),
          setDirection: () => {},
          setSpacing: () => {},
          layOutAnew: () => store.apply((model) => without(model, ['placed'])),
        };
      },
    };
    const model = free.replace({ title: 'T', boxes }, annotations);
    const document = TestBed.inject(DocumentRegistry).openLoaded(module, { model, name: 'T' });
    return { ...tools(document), layout: document.layout! };
  }

  it.each([[['a']], [['a', 'placed']]])(
    'clears the positions of notes too, in one step: %j',
    (boxes) => {
      const { store, list, layout } = openWithLayout([placed, FRAME], boxes);
      const before = store.model();
      expect(layout.arranged()).toBe(true);

      layout.layOutAnew();

      expect(list()).toStrictEqual([NOTE, FRAME]);
      expect(store.model().boxes).toEqual(['a']);
      expect(layout.arranged()).toBe(false);
      store.undo();
      expect(store.model()).toBe(before);
    },
  );

  it('has nothing to clear without a position', () => {
    const { store, layout } = openWithLayout([NOTE, FRAME], ['a']);
    const before = store.model();
    expect(layout.arranged()).toBe(false);
    layout.layOutAnew();
    expect(store.model()).toBe(before);
  });
});

describe('view mode and a locked document', () => {
  it.each(['view mode', 'locked'])('add and delete nothing: %s', (state) => {
    const { store, selection, command, enabled, reason, select } = open([NOTE, FRAME]);
    const before = store.model();
    const viewMode = TestBed.inject(ViewMode);
    if (state === 'locked') store.lock();
    else viewMode.toggle();

    for (const [id, ...ids] of [
      ['add-note', 'a'],
      ['add-frame', 'a'],
      ['delete', 'n'],
      ['delete', 'a', 'f'],
    ] as const) {
      select(...ids);
      expect(enabled(id)).toBe(false);
      command(id).run();
      expect(store.model()).toBe(before);
      expect(selection.ids()).toEqual(ids);
    }
    expect(reason('add-frame')).toBe(state === 'locked' ? undefined : 'not in view mode');
  });
});

describe('DocumentStore with notes and frames', () => {
  const drop = (model: Model) => without(model, ['a']);

  it('lets them go of a removed element in the same step, also when it completes one', () => {
    const { store } = open([NOTE, FRAME]);
    const before = store.model();
    const free = {
      title: 'T',
      boxes: ['b', 'c'],
      annotations: [
        { id: 'n', type: 'note', text: 'Why' },
        { id: 'f', type: 'frame', around: ['b'] },
      ],
    };

    store.apply(drop);
    expect(store.model()).toStrictEqual(free);
    store.undo();
    expect(store.model()).toBe(before);
    store.redo();
    expect(store.model()).toStrictEqual(free);
    store.undo();

    store.apply((model) => ({ ...model, title: 'New' }));
    store.amend(drop);
    expect(store.model()).toStrictEqual({ ...free, title: 'New' });
    store.undo();
    expect(store.model()).toBe(before);
  });

  it('keeps what a text or another program says', () => {
    const { store } = open([NOTE]);
    const written = drop(store.model());
    store.takeOver(written);
    expect(store.model()).toBe(written);

    const other = open([NOTE]);
    const kind = other.store.kind;
    vi.spyOn(kind, 'parse').mockReturnValue({ model: written, notes: [] });
    expect(other.store.tryReplaceText('')).toBeNull();
    expect(other.store.model()).toBe(written);
  });
});
