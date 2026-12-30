import { ApplicationRef, computed, DestroyRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { AnnotationSupport } from '@gravionlabs/cartouche-format';
import { DocumentRegistry, type OpenDocument } from './document-registry';
import { DocumentStore, HISTORY_LIMIT } from './document-store';
import { addBox, boxEditor, BoxListener, type Boxes } from './testing-kind';
import { DocumentView, Selection } from './view-state';

describe('DocumentRegistry', () => {
  let registry: DocumentRegistry;

  beforeEach(() => {
    BoxListener.alive = 0;
    registry = TestBed.inject(DocumentRegistry);
  });

  const settle = () => TestBed.inject(ApplicationRef).whenStable();
  const create = () => registry.create(boxEditor);
  const store = (document: OpenDocument) => document.store as DocumentStore<Boxes>;
  const boxes = (document: OpenDocument) => store(document).model().boxes;

  it('makes a new document through the kind, with names that differ', async () => {
    const first = await create();
    const second = await create();

    expect(store(first).model()).toEqual({ title: 'Untitled', boxes: ['a', 'b'] });
    expect(second.store.name()).toBe('Untitled 2');
    expect(registry.documents()).toEqual([first, second]);
    expect(registry.active()).toBe(second);
    expect(registry.anyDirty()).toBe(false);
  });

  it('finds the notes and frames of a kind that has them, also of one without a search', async () => {
    const module = await boxEditor.load();
    const annotations: AnnotationSupport<Boxes> = {
      list: () => [
        { id: 'why', type: 'note', text: 'Because' },
        { id: 'phase', type: 'frame', name: 'Phase 1', around: ['a'] },
      ],
      replace: (model) => model,
      targets: ({ boxes }) => boxes,
    };
    const kind = { ...module.kind, annotations };
    const found = [
      { id: 'why', texts: ['Because'] },
      { id: 'phase', texts: ['Phase 1'] },
    ];
    const model = kind.create('x');
    const own = [{ id: 'a', texts: ['A'] }];

    const without = registry.openLoaded({ ...module, kind }, { model, name: 'x' });
    const searchable = () => signal(own);
    const searched = registry.openLoaded({ ...module, kind, searchable }, { model, name: 'x' });

    expect(without.searchable!()).toEqual(found);
    expect(searched.searchable!()).toEqual([...own, ...found]);
    expect((await create()).searchable).toBeUndefined();
  });

  it('loads the module of the kind before it makes a document', async () => {
    const load = vi.fn<typeof boxEditor.load>().mockRejectedValue(new Error('offline'));

    await expect(registry.create({ ...boxEditor, load })).rejects.toThrow('offline');

    expect(load).toHaveBeenCalledOnce();
    expect(registry.documents()).toEqual([]);
  });

  it('gives each document its own stores and providers, and the root none', async () => {
    const first = await create();
    const second = await create();

    for (const token of [DocumentStore, Selection, DocumentView, BoxListener]) {
      expect(first.injector.get(token)).not.toBe(second.injector.get(token));
      expect(TestBed.inject(token, null)).toBeNull();
    }
  });

  it('never changes the undo history of another document', async () => {
    const first = await create();
    const second = await create();

    store(first).apply(addBox('c'));

    expect(store(first).canUndo()).toBe(true);
    expect(store(second).canUndo()).toBe(false);
    expect(boxes(second)).toEqual(['a', 'b']);

    store(second).undo();
    expect(boxes(first)).toEqual(['a', 'b', 'c']);
  });

  it('previews edits without a change that anyone could see', async () => {
    const document = store(await create());
    document.apply(addBox('c'));
    document.undo();
    document.setError('as before');
    const before = document.model();
    const seen = vi.fn<() => void>();
    const watch = computed(() => (seen(), document.model()));
    watch();

    const tried = document.preview(() => {
      expect(document.previewing).toBe(true);
      document.apply(addBox('d'));
      document.apply(addBox('e'));
      document.undo();
      document.setError('tried');
    });

    expect(tried.boxes).toEqual(['a', 'b', 'd']);
    expect(document.previewing).toBe(false);
    expect(watch()).toBe(before);
    expect(seen).toHaveBeenCalledOnce();
    expect(document.error()).toBe('as before');
    expect(document.canUndo()).toBe(false);
    expect(document.canRedo()).toBe(true);
    expect(() =>
      document.preview(() => {
        throw new Error('failed');
      }),
    ).toThrow('failed');
    expect(document.previewing).toBe(false);
  });

  it('undoes and redoes, and is unsaved exactly while the model differs', async () => {
    const document = store(await create());
    document.apply(addBox('c'));
    expect(document.dirty()).toBe(true);
    expect(registry.anyDirty()).toBe(true);

    document.undo();
    expect(document.dirty()).toBe(false);
    expect(document.canRedo()).toBe(true);

    document.redo();
    expect(document.model().boxes).toEqual(['a', 'b', 'c']);
    document.markSaved(document.model(), 'saved.boxes');
    expect(document.dirty()).toBe(false);
    expect(document.name()).toBe('saved.boxes');

    document.apply((model) => model);
    expect(document.canRedo()).toBe(false);
    expect(document.dirty()).toBe(false);
  });

  it('keeps a limited history', async () => {
    const document = store(await create());
    for (let i = 0; i <= HISTORY_LIMIT; i++) document.apply(addBox(`${i}`));
    let steps = 0;
    for (; document.canUndo(); steps++) document.undo();

    expect(steps).toBe(HISTORY_LIMIT);
  });

  it('takes a text as one step, and keeps the model and says why when it is none', async () => {
    const document = store(await create());

    expect(document.replaceText('')).toBe(false);
    expect(document.error()).toBe('The title is missing.');
    expect(document.canUndo()).toBe(false);

    expect(document.replaceText('Untitled\na\nb')).toBe(true);
    expect(document.error()).toBeNull();
    expect(document.canUndo()).toBe(false);

    expect(document.replaceText('Other\nx')).toBe(true);
    expect(document.model()).toEqual({ title: 'Other', boxes: ['x'] });
    expect(document.canUndo()).toBe(true);
  });

  it('opens a model that was read as saved, unless it is said to be unsaved', async () => {
    const model = { title: 'Read', boxes: [] };
    const read = await registry.open(boxEditor, { model, name: 'read.boxes' });
    const converted = await registry.open(boxEditor, { model, name: 'old', unsaved: true });

    expect(read.store.dirty()).toBe(false);
    expect(converted.store.dirty()).toBe(true);
  });

  it('shows the neighbour of a closed document and destroys its injector', async () => {
    const [first, second, third] = [await create(), await create(), await create()];
    const destroyed = vi.fn<() => void>();
    second.injector.get(DestroyRef).onDestroy(destroyed);
    registry.activate(second.id);

    registry.close(second.id);
    await settle();

    expect(destroyed).toHaveBeenCalledOnce();
    expect(BoxListener.alive).toBe(0);
    expect(registry.active()).toBe(third);

    registry.close(first.id);
    expect(registry.active()).toBe(third);
    registry.close(third.id);
    expect(registry.active()).toBeNull();
  });

  it('leaves nothing behind of what a document listened to', async () => {
    const documents = [await create(), await create()];
    for (const document of documents) document.injector.get(BoxListener);
    expect(BoxListener.alive).toBe(2);

    registry.close(documents[0]!.id);
    await settle();
    expect(BoxListener.alive).toBe(1);

    registry.close(documents[1]!.id);
    await settle();
    expect(BoxListener.alive).toBe(0);
  });

  it('ignores an id it does not know', async () => {
    const document = await create();

    registry.activate('none');
    registry.close('none');

    expect(registry.active()).toBe(document);
  });

  it('puts documents in an order at the places they have among all', async () => {
    const [a, b, c] = [await create(), await create(), await create()];

    registry.arrange([c.id, 'none', a.id, c.id]);

    expect(registry.documents()).toEqual([c, b, a]);
    expect(registry.active()).toBe(c);
  });

  it('counts what is brought to the front by the user, not by restoring', async () => {
    const first = await create();
    const module = await boxEditor.load();
    const chosen = registry.chosen;

    const behind = registry.openLoaded(module, { model: module.kind.create('x'), name: 'x' }, true);
    registry.activate(behind.id, true);
    registry.activate('none');
    expect(registry.chosen).toBe(chosen);
    expect(registry.active()).toBe(behind);

    registry.activate(first.id);
    expect(registry.chosen).toBe(chosen + 1);
  });
});
