import { TestBed } from '@angular/core/testing';
import { ViewMode } from '../canvas/view-mode';
import { HostError, type SessionDocument } from '../host/host';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { text, watched, yamlBoxes } from '../testing/session';
import type { DocumentStore } from './document-store';
import { provideEditorKinds } from './editor-kind';
import { SESSION_PAUSE, SessionSync, type TypedText } from './session-sync';
import { addBox, type Boxes } from './testing-kind';

const LINE = '# yaml-language-server: $schema=a.json';
const lined = (title: string, ...boxes: string[]) => `${LINE}\n${text(title, ...boxes)}`;

describe('SessionSync', () => {
  let host: MemoryHost;
  let session: ReturnType<typeof watched>;
  let sync: SessionSync;

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function create(document: string, readOnly = false) {
    host = new MemoryHost({ abilities: ['document-session'], document });
    session = watched(host, readOnly);
    TestBed.configureTestingModule({
      providers: [SessionSync, { provide: HOST, useValue: host }, provideEditorKinds(yamlBoxes)],
    });
    sync = TestBed.inject(SessionSync);
  }

  async function start(document: string, readOnly = false) {
    create(document, readOnly);
    await sync.start();
  }

  const store = () => sync.document()!.store as DocumentStore<Boxes>;
  const boxes = () => store().model().boxes;
  /** As the view does it: the edit, then the news of it. */
  const add = (id: string) => {
    store().apply(addBox(id));
    sync.changed();
  };
  const replace = (source: string) => {
    store().replaceText(source);
    sync.changed();
  };
  /** Lets what is under way finish, without the pause passing. */
  const settle = () => vi.advanceTimersByTimeAsync(0);
  const sent = () => vi.advanceTimersByTimeAsync(SESSION_PAUSE);
  const quiet = () => vi.spyOn(console, 'error').mockImplementation(() => {});
  const messages = () => sync.messages().join(' ');
  const typed = (unapplied: string): TypedText => ({
    flush: () => {},
    unapplied: () => unapplied,
  });

  describe('sending', () => {
    it('sends quick changes as one edit, after a pause, on the version they were made on', async () => {
      await start(text('T', 'a'));

      add('b');
      await vi.advanceTimersByTimeAsync(SESSION_PAUSE - 1);
      add('c');
      await vi.advanceTimersByTimeAsync(SESSION_PAUSE - 1);
      expect(session.edits).toEqual([]);
      await vi.advanceTimersByTimeAsync(1);
      expect(session.edits).toEqual([{ text: text('T', 'a', 'b', 'c'), version: 1 }]);

      add('d');
      await sent();
      expect(session.edits[1]).toEqual({ text: text('T', 'a', 'b', 'c', 'd'), version: 2 });
    });

    it('sends one edit at a time', async () => {
      await start(text('T', 'a'));
      session.holdEdits();
      add('b');
      await sent();
      add('c');
      await sent();
      sync.flush();
      expect(session.edits).toHaveLength(1);

      session.releaseEdits();
      await sent();

      expect(session.edits).toEqual([
        { text: text('T', 'a', 'b'), version: 1 },
        { text: text('T', 'a', 'b', 'c'), version: 2 },
      ]);
      expect(sync.messages()).toEqual([]);
    });

    it('sends nothing for a change that was taken back', async () => {
      await start(text('T', 'a'));

      add('b');
      store().undo();
      sync.changed();
      await sent();
      expect(session.edits).toEqual([]);

      // Another model that says the same, as after moving something there and back.
      add('b');
      store().apply((model) => ({ ...model, boxes: ['a'] }));
      sync.changed();
      await sent();
      expect(session.edits).toEqual([]);
    });
  });

  describe('texts of the host', () => {
    it('ignores a text that arrives late or twice', async () => {
      await start(text('T', 'a'));
      host.changeDocument(text('T', 'b'));
      host.changeDocument(text('T', 'c'));

      session.deliver({ text: text('T', 'b'), version: 2 });
      session.deliver({ text: text('T', 'other'), version: 3 });

      expect(boxes()).toEqual(['c']);
    });

    it('ignores a text that is older than what an edit has made', async () => {
      await start(text('T', 'a'));
      add('b');
      await sent();

      session.deliver({ text: text('T', 'a'), version: 1 });

      expect(boxes()).toEqual(['a', 'b']);
    });

    it('takes the report of the edit on its way as its own, and keeps what came after', async () => {
      await start(text('T', 'a'));
      session.holdEdits();
      add('b');
      await sent();
      add('c');

      session.deliver({ text: text('T', 'a', 'b').replaceAll('\n', '\r\n'), version: 2 });

      expect(boxes()).toEqual(['a', 'b', 'c']);
      expect(sync.messages()).toEqual([]);
    });

    it('drops a change not yet sent for a newer text, and says so', async () => {
      await start(text('T', 'a'));
      add('mine');

      host.changeDocument(text('T', 'theirs'));
      await sent();

      expect(boxes()).toEqual(['theirs']);
      expect(session.edits).toEqual([]);
      expect(messages()).toContain('was not applied');
      sync.dismiss();
      expect(sync.messages()).toEqual([]);
    });

    it('drops typed text that is not read for a newer text, and says so', async () => {
      await start(text('T', 'a'));
      sync.typed = () => typed(text('T', 'mine'));

      host.changeDocument(text('T', 'theirs'));

      expect(messages()).toContain('was not applied');
    });

    it('says nothing when both sides made the same change', async () => {
      await start(text('T', 'a'));
      add('b');

      host.changeDocument(text('T', 'a', 'b'));
      await sent();

      expect(session.edits).toEqual([]);
      expect(sync.messages()).toEqual([]);
    });
  });

  describe('a refused or failed edit', () => {
    it('takes over the newer text and never sends the refused change again', async () => {
      quiet();
      await start(text('T', 'a'));
      session.holdEdits();
      // Only the refusal tells of the change of the host.
      session.holdChanges();
      add('mine');
      await sent();
      host.changeDocument(text('T', 'theirs'));

      session.releaseEdits();
      await sent();
      await sent();

      expect(boxes()).toEqual(['theirs']);
      expect(session.edits).toHaveLength(1);
      expect(await session.read()).toEqual({ text: text('T', 'theirs'), version: 2 });
      expect(messages()).toContain('was not applied');
    });

    it('goes back to the text of a readable host when an edit fails', async () => {
      quiet();
      await start(text('T', 'a'));
      host.failNextWrite('denied');

      add('mine');
      await sent();
      await sent();

      expect(boxes()).toEqual(['a']);
      expect(session.edits).toHaveLength(1);
      expect(messages()).toContain('was not applied: The write failed: denied.');
    });

    it('goes back to the known text when the host cannot be read either', async () => {
      quiet();
      await start(text('T', 'a'));
      host.failNextWrite('other');
      vi.spyOn(session.session, 'read').mockRejectedValueOnce(new HostError('other'));

      add('mine');
      await sent();
      await sent();

      expect(boxes()).toEqual(['a']);
      expect(session.edits).toHaveLength(1);
      expect(messages()).toContain('was not applied');
    });

    it('drops what was changed on the same text while the refused edit was on its way', async () => {
      quiet();
      await start(text('T', 'a'));
      session.holdEdits();
      host.failNextWrite('denied');
      add('mine');
      await sent();
      add('more');

      session.releaseEdits();
      await sent();
      await sent();

      expect(boxes()).toEqual(['a']);
      expect(session.edits).toHaveLength(1);
    });

    it('keeps what was changed on a newer text while the refused edit was on its way', async () => {
      quiet();
      await start(text('T', 'a'));
      session.holdEdits();
      add('mine');
      await sent();
      host.changeDocument(text('T', 'theirs'));
      add('after');

      session.releaseEdits();
      await sent();
      await sent();

      expect(await session.read()).toEqual({ text: text('T', 'theirs', 'after'), version: 3 });
      expect(boxes()).toEqual(['theirs', 'after']);
      expect(messages()).toContain('was not applied');
    });
  });

  describe('an unreadable text', () => {
    it('is told with its place at the start, until the text can be read', async () => {
      await start('');

      expect(sync.document()).toBeNull();
      expect(sync.unreadable()).toMatchObject({ line: 1, column: 1 });

      host.changeDocument(text('T', 'a'));

      expect(sync.unreadable()).toBeNull();
      expect(boxes()).toEqual(['a']);
    });

    it('drops the unsent change, sends nothing meanwhile and returns', async () => {
      await start(text('T', 'a'));
      add('mine');

      host.changeDocument(text(''));
      add('more');
      await sent();

      expect(sync.unreadable()?.message).toBe('The title is missing.');
      expect(messages()).toContain('was not applied');
      expect(session.edits).toEqual([]);

      host.changeDocument(text('T', 'b'));
      await sent();

      expect(sync.unreadable()).toBeNull();
      expect(boxes()).toEqual(['b']);
      expect(session.edits).toEqual([]);
    });
  });

  describe('the schema line', () => {
    it('is kept through an edit, and nothing is sent on opening', async () => {
      await start(lined('T', 'a'));
      await sent();
      expect(session.edits).toEqual([]);

      add('b');
      await sent();

      expect(session.edits.map((edit) => edit.text)).toEqual([lined('T', 'a', 'b')]);
      expect(sync.messages()).toEqual([]);
    });

    it('is sent when it is added, changed or removed', async () => {
      await start(text('T', 'a'));
      const texts = [lined('T', 'a'), `${LINE}2\n${text('T', 'a')}`, text('T', 'a')];

      for (const source of texts) {
        replace(source);
        await sent();
      }

      expect(session.edits.map((edit) => edit.text)).toEqual(texts);
      expect(sync.messages()).toEqual([]);
    });

    it('is taken over when nothing else was changed outside', async () => {
      await start(text('T', 'a'));

      host.changeDocument(lined('T', 'a'));
      await sent();

      expect(store().schemaLine()).toBe(LINE);
      expect(session.edits).toEqual([]);
    });

    it('is said to be lost when a change outside overtakes it before it is sent', async () => {
      await start(text('T', 'a'));
      replace(lined('T', 'a'));

      host.changeDocument(text('T', 'b'));

      expect(messages()).toContain('was not applied');
      expect(store().schemaLine()).toBeNull();
    });
  });

  describe('a read-only document', () => {
    it('is locked in view mode, sends nothing and still takes newer texts', async () => {
      await start(text('T', 'a'), true);
      add('b');
      sync.flush();
      await sent();

      expect(boxes()).toEqual(['a']);
      expect(session.edits).toEqual([]);
      expect(store().locked()).toBe(true);
      expect(TestBed.inject(ViewMode).readOnly()).toBe(true);

      host.changeDocument(text('New', 'c'));

      expect(boxes()).toEqual(['c']);
      expect(store().locked()).toBe(true);
    });
  });

  describe('after the end', () => {
    it('sends the waiting change, and after that nothing', async () => {
      await start(text('T', 'a'));
      const draft = vi.fn<(text: string | null, version: number) => void>();
      session.session.draft = draft;
      add('b');

      sync.close();
      await settle();
      expect(session.edits).toEqual([{ text: text('T', 'a', 'b'), version: 1 }]);
      draft.mockClear();

      add('c');
      sync.flush();
      sync.report();
      await sent();
      host.changeDocument(text('T', 'theirs'));
      session.deliver({ text: text('T', 'theirs'), version: 9 });

      expect(session.edits).toHaveLength(1);
      expect(draft).not.toHaveBeenCalled();
      expect(boxes()).toEqual(['a', 'b', 'c']);
    });

    it('does not act on a refusal that arrives then', async () => {
      quiet();
      await start(text('T', 'a'));
      session.holdEdits();
      host.failNextWrite('denied');
      add('mine');
      await sent();

      sync.close();
      session.releaseEdits();
      await sent();

      expect(boxes()).toEqual(['a', 'mine']);
      expect(sync.messages()).toEqual([]);
    });

    it('does not take the answer of an edit that arrives then', async () => {
      await start(text('T', 'a'));
      let answer!: (document: SessionDocument) => void;
      vi.spyOn(session.session, 'edit').mockReturnValue(
        new Promise((resolve) => (answer = resolve)),
      );
      add('mine');
      await sent();

      sync.close();
      // A host may change the text on its way.
      answer({ text: text('T', 'rewritten'), version: 2 });
      await settle();

      expect(boxes()).toEqual(['a', 'mine']);
    });

    it('shows no document whose first read ends then', async () => {
      create(text('T', 'a'));
      const started = sync.start();

      sync.close();
      await started;

      expect(sync.document()).toBeNull();
    });
  });
});
