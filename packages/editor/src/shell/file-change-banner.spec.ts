import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DocumentRegistry } from '../documents/document-registry';
import type { DocumentStore } from '../documents/document-store';
import { provideEditorKinds } from '../documents/editor-kind';
import { addBox, boxEditor, boxKind, type Boxes } from '../documents/testing-kind';
import { DocumentView, Selection, SourceDraft } from '../documents/view-state';
import { HOST_ABILITIES, type HostAbility } from '../host/host';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { DocumentFiles } from './document-files';
import { Shell } from './shell';
import { MemoryStorage, provideMemoryStorage } from '../testing/memory-storage';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

// `boxKind` reads the title and one box per line.
const kind = { ...boxKind, filePatterns: ['*.boxes'] };
const editor = { ...boxEditor, load: async () => ({ ...(await boxEditor.load()), kind }) };
const text = (...boxes: string[]) => ['t', ...boxes].join('\n');
const FILE = 'a.boxes';

describe('a file changed by others', () => {
  let host: MemoryHost;
  let fixture: ComponentFixture<Shell>;
  let registry: DocumentRegistry;
  let files: DocumentFiles;

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  const setUp = async (abilities?: readonly HostAbility[]) => {
    // Another spec file may have left the source panel open, which then says what waits.
    const storage = new MemoryStorage();
    host = new MemoryHost({ abilities, files: { [FILE]: text('a', 'b') } });
    TestBed.configureTestingModule({
      providers: [
        provideMemoryStorage(storage),
        { provide: HOST, useValue: host },
        provideEditorKinds(editor),
      ],
    });
    registry = TestBed.inject(DocumentRegistry);
    files = TestBed.inject(DocumentFiles);
    fixture = TestBed.createComponent(Shell);
    await settle();
  };
  const open = async (name = FILE) => {
    host.pickNext(name);
    const [file] = (await host.open({ filters: [] }))!;
    const { model } = kind.parse(file!.content);
    const opened = await registry.open(editor, { model, name, file: file!.ref });
    await settle();
    return opened;
  };
  const writeFile = async (content: string, name = FILE) => {
    host.writeFile(name, content);
    await settle();
  };
  const store = () => registry.active()!.store as DocumentStore<Boxes>;
  const edit = async (box: string) => {
    store().apply(addBox(box));
    await settle();
  };
  const element = () => fixture.nativeElement as HTMLElement;
  const messages = () =>
    [...element().querySelectorAll('cx-file-change-banner [role=alert]')].map((message) =>
      message.textContent?.replace(/\s+/g, ' ').trim(),
    );
  const reloaded = '"a.boxes" has changed outside the editor and was reloaded.';
  const CHANGED = '"a.boxes" has changed outside the editor.';
  const CHANGED_BOTH = '"a.boxes" has changed outside the editor, and it has unsaved changes here.';
  const answer = async (name: string) => {
    element().querySelector<HTMLButtonElement>(`[data-answer=${name}]`)!.click();
    await settle();
  };

  it('reloads a document without changes at once, as one undo step, and says so', async () => {
    await setUp();
    const document = await open();
    const view = document.injector.get(DocumentView);
    const selection = document.injector.get(Selection);
    selection.set(['a', 'b']);
    view.viewport = { scale: 2, position: { x: 5, y: 6 } };
    await settle();

    await writeFile(text('a', 'c'));

    expect(messages()).toEqual([]);
    expect(store().notice()).toBe(reloaded);
    expect(store().model().boxes).toEqual(['a', 'c']);
    expect(store().dirty()).toBe(false);
    expect(store().error()).toBeNull();
    expect(selection.ids()).toEqual(['a']);
    expect(view.viewport).toEqual({ scale: 2, position: { x: 5, y: 6 } });
    expect(host.questions).toEqual([]);
    store().undo();
    expect(store().model().boxes).toEqual(['a', 'b']);
    expect(store().canUndo()).toBe(false);

    await files.save();
    expect(host.questions).toEqual([]);
    expect(host.readFile(FILE)).toBe(text('a', 'b'));
  });

  it('reloads again at every further change', async () => {
    await setUp();
    await open();

    await writeFile(text('c'));
    await writeFile(text('d'));

    expect(messages()).toEqual([]);
    expect(store().model().boxes).toEqual(['d']);
  });

  it('reloads a document of another tab', async () => {
    await setUp();
    const first = await open();
    host.writeFile('b.boxes', text());
    await open('b.boxes');

    await writeFile(text('c'));

    expect(messages()).toEqual([]);
    expect((first.store.model() as Boxes).boxes).toEqual(['c']);
    expect(first.store.notice()).toBe(reloaded);
  });

  it('keeps the message and sets no error while the file cannot be parsed', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await setUp();
    await open();

    await writeFile('');

    expect(messages()).toEqual([CHANGED]);
    expect(store().error()).toBeNull();
    expect(store().notice()).toBeNull();
    expect(store().model().boxes).toEqual(['a', 'b']);
    expect(store().canUndo()).toBe(false);

    await writeFile(text('c'));

    expect(messages()).toEqual([]);
    expect(store().model().boxes).toEqual(['c']);
    expect(store().notice()).toBe(reloaded);
  });

  /** A field as the inspector and the canvas of an editor have them. */
  const field = () => {
    const input = window.document.createElement('input');
    input.value = 'a';
    window.document.body.append(input);
    onTestFinished(() => input.remove());
    input.focus();
    expect(window.document.activeElement).toBe(input);
    return input;
  };
  const type = (input: HTMLInputElement, value: string) => {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };

  it('asks while a field holds typed text that is not committed', async () => {
    await setUp();
    await open();
    const input = field();
    type(input, 'ab');

    await writeFile(text('c'));

    expect(messages()).toEqual([CHANGED]);
    expect(store().model().boxes).toEqual(['a', 'b']);
  });

  it.each([
    ['nothing was typed', () => {}],
    [
      'the typed text was committed',
      (input: HTMLInputElement) => {
        type(input, 'ab');
        input.dispatchEvent(new Event('change', { bubbles: true }));
      },
    ],
    [
      'the typed text was taken back',
      (input: HTMLInputElement) => {
        type(input, 'ab');
        type(input, 'a');
      },
    ],
    [
      'the field with the text is gone',
      (input: HTMLInputElement) => {
        type(input, 'ab');
        input.remove();
      },
    ],
  ])('reloads with a focused field when %s', async (_, act) => {
    await setUp();
    await open();
    act(field());

    await writeFile(text('c'));

    expect(messages()).toEqual([]);
    expect(store().model().boxes).toEqual(['c']);
  });

  it.each([
    ['is not read yet', false],
    ['is not valid', false],
    ['is not valid and was left in another tab', true],
  ])('asks while the typed text of the source %s', async (_, elsewhere) => {
    await setUp();
    const document = await open();
    const draft = document.injector.get(SourceDraft);
    if (elsewhere)
      draft.kept = { text: '', model: store().model(), schemaLine: null, invalid: true };
    else draft.unapplied = () => '';

    await writeFile(text('c'));

    expect(messages()).toEqual([CHANGED]);
    expect((document.store.model() as Boxes).boxes).toEqual(['a', 'b']);
  });

  it('keeps an edit made while the changed file was read', async () => {
    await setUp();
    await open();
    const release = holdRead();
    await writeFile(text('c'));

    await edit('mine');
    await release();

    expect(store().model().boxes).toEqual(['a', 'b', 'mine']);
    expect(messages()).toEqual([CHANGED_BOTH]);
    await expectSaveToAsk(text('c'));
  });

  it('keeps what was saved while the changed file was read', async () => {
    await setUp();
    await open();
    const release = holdRead();
    await writeFile(text('c'));

    await edit('mine');
    host.answerNext('overwrite');
    await files.save();
    await settle();
    await release();

    expect(store().model().boxes).toEqual(['a', 'b', 'mine']);
    expect(store().dirty()).toBe(false);
  });

  it('offers a document with changes to lose them or to keep them', async () => {
    await setUp();
    await open();
    await edit('mine');

    await writeFile(text('theirs'));

    expect(messages()).toEqual([
      '"a.boxes" has changed outside the editor, and it has unsaved changes here.',
    ]);
    expect(element().querySelector('[data-answer=reload]')?.textContent?.trim()).toBe(
      'Reload and lose my changes',
    );
    await answer('keep');
    expect(messages()).toEqual([]);
    expect(store().model().boxes).toEqual(['a', 'b', 'mine']);

    await files.save();
    expect(host.questions.map(({ title }) => title)).toEqual(['File changed on disk']);
    expect(host.readFile(FILE)).toBe(text('theirs'));
  });

  it('keeps the document and the question when the file cannot be reloaded', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await setUp();
    await open();
    await edit('mine');
    await writeFile('');

    await answer('reload');

    expect(store().error()).toBe('"a.boxes" could not be reloaded: The title is missing.');
    expect(store().model().boxes).toEqual(['a', 'b', 'mine']);
    expect(messages()).toHaveLength(1);
  });

  it('asks nothing when the file says what the document says', async () => {
    await setUp();
    await open();
    await edit('c');

    await writeFile(text('a', 'b', 'c'));

    expect(messages()).toEqual([]);
    expect(store().dirty()).toBe(false);
  });

  it('reports a deleted file and counts the document as unsaved', async () => {
    await setUp();
    await open();

    host.removeFile(FILE);
    await settle();

    expect(messages()).toEqual([
      '"a.boxes" was deleted. The document stays open and is not saved.',
    ]);
    expect(registry.documents()).toHaveLength(1);
    expect(store().dirty()).toBe(true);

    await answer('dismiss');
    host.saveNextAs('new.boxes');
    await files.save();
    expect(host.readFile('new.boxes')).toBe(text('a', 'b'));
    expect(host.readFile(FILE)).toBeUndefined();
    expect(store().dirty()).toBe(false);
  });

  /** Holds back the next read, which gives what the file said when it was asked. */
  const holdRead = () => {
    const read = host.read.bind(host);
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    vi.spyOn(host, 'read').mockImplementationOnce(async (ref) => {
      const file = await read(ref);
      await released;
      return file;
    });
    return async () => {
      release();
      await settle();
    };
  };
  /** Answers the message of an edited document and holds back the reading for it. */
  const reloadHeld = async () => {
    await edit('mine');
    await writeFile(text('c'));
    const release = holdRead();
    await answer('reload');
    return release;
  };
  /** Saving must ask before it writes over `content`. */
  const expectSaveToAsk = async (content: string) => {
    await files.save();
    expect(host.questions.map(({ title }) => title)).toEqual(['File changed on disk']);
    expect(host.readFile(FILE)).toBe(content);
  };

  it.each([
    ['once', [text('d')]],
    ['twice', [text('d'), text('e')]],
  ])('takes over what changed %s while the file was reloaded', async (_, later) => {
    await setUp();
    await open();
    const release = await reloadHeld();

    for (const content of later) await writeFile(content);
    await release();

    expect(messages()).toEqual([]);
    expect(store().model().boxes).toEqual([later.at(-1)!.split('\n')[1]]);
    store().undo();
    expect(store().model().boxes).toEqual(['c']);
  });

  it('asks nothing when a change during the reload brings back what was read', async () => {
    await setUp();
    await open();
    const release = await reloadHeld();

    await writeFile(text('d'));
    await writeFile(text('c'));
    await release();

    expect(messages()).toEqual([]);
    expect(store().dirty()).toBe(false);
    await files.save();
    expect(host.questions).toEqual([]);
  });

  it('says that the file was deleted while it was reloaded', async () => {
    await setUp();
    await open();
    const release = await reloadHeld();

    host.removeFile(FILE);
    await settle();
    await release();

    expect(messages()).toEqual([
      '"a.boxes" was deleted. The document stays open and is not saved.',
    ]);
    expect(store().dirty()).toBe(true);
    host.cancelNextDialog();
    await files.save();
    expect(host.readFile(FILE)).toBeUndefined();
  });

  it('keeps an edit made while the file was reloaded, and warns', async () => {
    await setUp();
    await open();
    const release = await reloadHeld();

    await edit('later');
    await release();

    expect(store().model().boxes).toEqual(['a', 'b', 'mine', 'later']);
    expect(messages()).toEqual([
      '"a.boxes" has changed outside the editor, and it has unsaved changes here.',
    ]);
    await expectSaveToAsk(text('c'));
  });

  it('speaks of no unsaved changes when an unedited file is deleted and created again', async () => {
    await setUp();
    await open();
    host.removeFile(FILE);
    await settle();

    await writeFile(text('c'));

    expect(messages()).toEqual(['"a.boxes" has changed outside the editor.']);
    expect(element().querySelector('[data-answer=reload]')?.textContent?.trim()).toBe('Reload');
    expect(element().querySelector('[data-answer=keep]')?.textContent?.trim()).toBe(
      'Keep as it is',
    );
    // The model is in no file, so closing still asks.
    expect(store().dirty()).toBe(true);
    await expectSaveToAsk(text('c'));
    await answer('reload');
    expect(store().model().boxes).toEqual(['c']);
    expect(store().dirty()).toBe(false);
  });

  it('is saved again when the deleted file comes back as it was', async () => {
    await setUp();
    await open();
    host.removeFile(FILE);
    await settle();

    await writeFile(text('a', 'b'));

    expect(messages()).toEqual([]);
    expect(store().dirty()).toBe(false);
    await files.save();
    expect(host.questions).toEqual([]);
  });

  it('warns about the changes of an edited document whose file was created again', async () => {
    await setUp();
    await open();
    await edit('mine');
    host.removeFile(FILE);
    await settle();

    await writeFile(text('theirs'));

    expect(messages()).toEqual([
      '"a.boxes" has changed outside the editor, and it has unsaved changes here.',
    ]);
    expect(element().querySelector('[data-answer=reload]')?.textContent?.trim()).toBe(
      'Reload and lose my changes',
    );
    await expectSaveToAsk(text('theirs'));
  });

  it('takes its own saving for no change, and watches the file of save as', async () => {
    await setUp();
    await open();
    await edit('c');
    await files.save();
    host.saveNextAs('b.boxes');
    await files.saveAs();
    await settle();
    expect(messages()).toEqual([]);

    await writeFile(text('x'));
    expect(store().model().boxes).toEqual(['a', 'b', 'c']);
    await writeFile(text('y'), 'b.boxes');
    expect(store().model().boxes).toEqual(['y']);
  });

  it('shows a change of another document and ends watching a closed one', async () => {
    await setUp();
    const first = await open();
    host.writeFile('b.boxes', text());
    const second = await open('b.boxes');
    registry.activate(first.id);
    await edit('mine');
    registry.activate(second.id);
    await settle();

    await writeFile(text('c'));
    expect(element().querySelector('[data-answer=reload]')).toBeNull();
    await answer('show');
    expect(registry.active()).toBe(first);
    expect(element().querySelector('[data-answer=reload]')).not.toBeNull();

    const read = vi.spyOn(host, 'read');
    registry.close(second.id);
    await settle();
    await writeFile(text('d'), 'b.boxes');
    expect(read).not.toHaveBeenCalled();
  });

  it('changes nothing with a host that cannot watch', async () => {
    await setUp(HOST_ABILITIES.filter((a) => a !== 'watch' && a !== 'document-session'));
    const watch = vi.spyOn(host, 'watch');
    await open();

    await writeFile(text('c'));
    host.removeFile(FILE);
    await settle();

    expect(watch).not.toHaveBeenCalled();
    expect(messages()).toEqual([]);
    expect(store().dirty()).toBe(false);
  });
});
