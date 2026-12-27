import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DOCUMENT_INIT, DocumentStore } from '../documents/document-store';
import { SourceDraft } from '../documents/view-state';
import { SOURCE_DEBOUNCE_MS, SourceSync } from './source-sync';
import { itemKind, type Items } from './testing-yaml-kind';

const TEXT = 'items:\n  - id: a\n    name: Alpha\n  - id: b\n    name: Beta\n';
const rename = (name: string) => (model: Items) => ({
  items: model.items.map((item) => (item.id === 'a' ? { ...item, name } : item)),
});

describe('SourceSync', () => {
  let store: DocumentStore<Items>;
  let draft: SourceDraft;
  let sync: SourceSync<Items>;

  beforeEach(() => {
    vi.useFakeTimers();
    const model = itemKind.create('');
    const injector = createEnvironmentInjector(
      [
        { provide: DOCUMENT_INIT, useValue: { id: '1', kind: itemKind, model, name: 'x' } },
        DocumentStore,
      ],
      TestBed.inject(EnvironmentInjector),
    );
    store = injector.get(DocumentStore) as DocumentStore<Items>;
    draft = new SourceDraft();
    sync = new SourceSync(store, draft);
  });

  afterEach(() => vi.useRealTimers());

  const type = (text: string) => {
    sync.edit(text);
    vi.advanceTimersByTime(SOURCE_DEBOUNCE_MS);
    // What the panel does when the model changes.
    sync.modelChanged();
  };
  const nameOfA = () => store.model().items[0]!.name;

  it('starts with the text of the model', () => {
    expect(sync.text()).toBe(TEXT);
    expect(sync.status()).toEqual({ kind: 'synced' });
  });

  it('applies a valid text after a pause as one undo step, and leaves the text as typed', () => {
    const typed = TEXT.replace('name: Alpha', 'name:   Gamma');
    sync.edit(TEXT.replace('Alpha', 'G'));
    vi.advanceTimersByTime(SOURCE_DEBOUNCE_MS - 1);
    sync.edit(typed);
    expect(sync.status()).toEqual({ kind: 'pending' });
    expect(nameOfA()).toBe('Alpha');

    vi.advanceTimersByTime(SOURCE_DEBOUNCE_MS);
    sync.modelChanged();

    expect(nameOfA()).toBe('Gamma');
    expect(sync.text()).toBe(typed);
    store.undo();
    expect(nameOfA()).toBe('Alpha');
    expect(store.canUndo()).toBe(false);
  });

  it('follows changes of the diagram, also back to a model that came from the text', () => {
    type(TEXT.replace('name: Alpha', 'name:   Gamma'));

    store.apply(rename('Delta'));
    sync.modelChanged();
    expect(sync.text()).toContain('name: Delta');

    store.undo();
    sync.modelChanged();
    expect(sync.text()).toBe(TEXT.replace('Alpha', 'Gamma'));
  });

  it.each([
    ['a syntax error', 'items:\n  - id: a\n    name: [\n', /Not valid YAML/, 4],
    ['a wrong value', TEXT.replace('name: Beta', 'name: 2'), /A name is text/, 5],
  ])('shows %s at its line and keeps the diagram', (_, text, message, line) => {
    const before = store.model();

    type(text);

    const status = sync.status();
    expect(status.kind === 'error' && status.error.message).toMatch(message);
    expect(status.kind === 'error' && status.error.line).toBe(line);
    expect(store.model()).toBe(before);
    expect(store.error()).toBeNull();
    expect(sync.text()).toBe(text);
  });

  it('recovers when the text is valid again', () => {
    type('items: 1');
    type(TEXT.replace('Alpha', 'Gamma'));

    expect(sync.status()).toEqual({ kind: 'synced' });
    expect(nameOfA()).toBe('Gamma');
  });

  it('drops a pending text when the diagram changes under it', () => {
    sync.edit(TEXT.replace('Alpha', 'Typed'));
    store.apply(rename('Delta'));
    sync.flush();
    vi.advanceTimersByTime(SOURCE_DEBOUNCE_MS);

    expect(nameOfA()).toBe('Delta');
    expect(sync.text()).toContain('name: Delta');
  });

  it('records no step for a comment, and says that it has one', () => {
    expect(sync.commented()).toBe(false);

    type(`# mine\n${TEXT}`);

    expect(sync.commented()).toBe(true);
    expect(store.canUndo()).toBe(false);
  });

  it('looks for comments in a text once it is read, not on every keystroke', () => {
    expect(sync.commented()).toBe(false);

    sync.edit(`# mine\n${TEXT}`);
    expect(sync.commented()).toBe(false);

    vi.advanceTimersByTime(SOURCE_DEBOUNCE_MS);
    expect(sync.commented()).toBe(true);

    sync.edit(TEXT);
    expect(sync.commented()).toBe(true);

    vi.advanceTimersByTime(SOURCE_DEBOUNCE_MS);
    expect(sync.commented()).toBe(false);
  });

  it('applies what is pending when closed', () => {
    sync.edit(TEXT.replace('Alpha', 'Gamma'));

    sync.close();

    expect(nameOfA()).toBe('Gamma');
    expect(draft.kept).toBeNull();
  });

  it('keeps an invalid text for the next time, unless the diagram changed', () => {
    sync.edit('items: [');
    sync.close();

    const again = new SourceSync(store, draft);
    expect(again.text()).toBe('items: [');
    expect(again.status().kind).toBe('error');

    store.apply(rename('Delta'));
    expect(new SourceSync(store, draft).text()).toContain('name: Delta');
  });

  it('places elements in the text and finds them there', () => {
    expect(sync.rangesOf(['b', 'unknown'])).toMatchObject([{ line: 4 }]);
    expect(sync.elementAt(3, 8)).toBe('a');
    expect(sync.elementAt(4, 1)).toBe('b');
    expect(sync.elementAt(1, 2)).toBeUndefined();

    sync.edit('items: [');

    expect(sync.rangesOf(['b'])).toEqual([]);
    expect(sync.elementAt(3, 8)).toBeUndefined();
  });

  const LINE = '# yaml-language-server: $schema=a.json';

  it('adds, changes and removes the schema line, which counts as a change without a step', () => {
    store.markSaved(store.model(), 'a.yaml');

    for (const line of [LINE, `${LINE}?v=2`]) {
      type(`${line}\n${TEXT}`);

      expect(store.schemaLine()).toBe(line);
      expect(store.fileText()).toBe(`${line}\n${TEXT}`);
      expect(store.dirty()).toBe(true);
      expect(store.canUndo()).toBe(false);
      expect(sync.text()).toBe(`${line}\n${TEXT}`);
      expect(sync.commented()).toBe(false);
    }

    type(TEXT);

    expect(store.schemaLine()).toBeNull();
    expect(store.fileText()).toBe(TEXT);
    expect(store.dirty()).toBe(false);
  });

  it('writes the line before the text of a model changed in the diagram', () => {
    type(`${LINE}\n${TEXT}`);

    store.apply(rename('Delta'));
    sync.modelChanged();

    expect(sync.text()).toBe(`${LINE}\n${TEXT.replace('Alpha', 'Delta')}`);
  });

  it('shows a schema line that was taken over without another model', () => {
    store.takeOverSchemaLine(LINE);
    sync.modelChanged();

    expect(sync.text()).toBe(`${LINE}\n${TEXT}`);
  });

  it('counts the lines of the text for places in it', () => {
    type(`${LINE}\n${TEXT}`);

    expect(sync.rangesOf(['b'])).toMatchObject([{ line: 5 }]);
    expect(sync.elementAt(4, 8)).toBe('a');
  });

  it('keeps the line while the model is locked or a text is only tried', () => {
    const release = store.lock();
    store.replaceText(`${LINE}\n${TEXT}`);
    expect(store.schemaLine()).toBeNull();
    release();

    store.preview(() => void store.tryReplaceText(`${LINE}\n${TEXT}`));
    expect(store.schemaLine()).toBeNull();
    expect(store.fileText()).toBe(TEXT);
  });
});
