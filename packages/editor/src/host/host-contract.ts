/**
 * The contract tests of {@link Host}: every host runs them. A host that leaves an ability out skips its tests and has
 * to refuse the calls instead.
 */
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import {
  HostError,
  HostExtensionToken,
  HostUnsupportedError,
  type FileEntry,
  type FileRef,
  type FolderEntry,
  type Host,
  type HostAbility,
  type OpenedFile,
} from './host';

/**
 * A host with the world around it, so that the tests can play the user and the other programs. A harness implements
 * what the abilities of its host need; the rest is never called.
 */
export interface HostHarness {
  readonly host: Host;
  /** Removes a file as another program would; needed with `recent-files` and `file-session`. */
  removeFile?(name: string): void | Promise<void>;
  /** Creates or changes a file as another program would. */
  writeFile(name: string, content: string): void | Promise<void>;
  readFile(name: string): string | undefined | Promise<string | undefined>;
  /** What the user picks in the next open dialog. */
  pickNext(...names: string[]): void;
  /** The folder the user picks in the next folder dialog; needed with `folders`. A file `a/b` is `b` in `a`. */
  pickNextFolder?(name: string): void;
  /**
   * For a host with `linked-files` that opens no files itself: makes a file the document of its
   * session, and gives the ref of it.
   */
  openDocument?(name: string, content: string): FileRef | Promise<FileRef>;
  /** The file that such a host showed last, for `openLinked` that resolves to `null`. */
  shown?(): OpenedFile | undefined;
  /** Removes a folder with what is in it; needed with `folders`. */
  removeFolder?(name: string): void | Promise<void>;
  /** The user cancels the next dialog. */
  cancelNextDialog(): void;
  answerNext(id: string): void;
  failNextWrite(code: 'no-space'): void;
  requestOpen(name: string): void | Promise<void>;
  /** Changes the document of the session as another editor would. */
  changeDocument(text: string): void | Promise<void>;
  dispose?(): void | Promise<void>;
  /** Set when `saveAs` has no dialog that could be cancelled, as with a download. */
  readonly savesWithoutDialog?: boolean;
}

const FILTERS = [{ description: 'Diagrams', patterns: ['*.uml.yaml'] }];
const A = 'a.uml.yaml';
const B = 'b.uml.yaml';

export function describeHostContract(
  name: string,
  abilities: readonly HostAbility[],
  create: () => HostHarness | Promise<HostHarness>,
): void {
  const has = (ability: HostAbility) => abilities.includes(ability);

  describe(`Host contract: ${name}`, () => {
    let harness: HostHarness;
    let host: Host;

    beforeEach(async () => {
      harness = await create();
      host = harness.host;
    });

    afterEach(async () => {
      await harness.dispose?.();
    });

    async function openFile(file: string, content: string): Promise<OpenedFile> {
      await harness.writeFile(file, content);
      harness.pickNext(file);
      const [opened] = (await host.open({ filters: FILTERS })) ?? [];
      if (!opened) throw new Error(`${file} was not opened`);
      return opened;
    }

    const failsWith = (call: Promise<unknown>, code: HostError['code']) =>
      expect(call).rejects.toSatisfy((e) => e instanceof HostError && e.code === code);

    it('offers the abilities it is tested with', () => {
      expect([...host.abilities].sort()).toEqual([...abilities].sort());
      expect(host.drafts !== undefined).toBe(has('drafts'));
      expect(host.fileSession !== undefined).toBe(has('file-session'));
      expect(host.session !== undefined).toBe(has('document-session'));
    });

    it('resolves a question to the chosen answer, or to null when cancelled', async () => {
      const question = { title: 'T', message: 'M', answers: [{ id: 'yes', label: 'Yes' }] };
      harness.answerNext('yes');
      await expect(host.confirm(question)).resolves.toBe('yes');
      harness.cancelNextDialog();
      await expect(host.confirm(question)).resolves.toBeNull();
    });

    it('copies text', async () => {
      await expect(host.copy({ text: 'x' })).resolves.toBeUndefined();
    });

    it('knows no extension nobody offers', () => {
      expect(host.extension(new HostExtensionToken<string>('unknown'))).toBeUndefined();
    });

    describe.skipIf(!has('files'))('files', () => {
      it('opens the file the user picks', async () => {
        const opened = await openFile(A, 'one');
        expect(opened.ref.name).toBe(A);
        expect(opened.content).toBe('one');
      });

      it('opens several files only when asked to', async () => {
        await harness.writeFile(A, 'a');
        await harness.writeFile(B, 'b');
        harness.pickNext(A, B);
        const opened = await host.open({ filters: FILTERS, multiple: true });
        expect(opened?.map((file) => file.content)).toEqual(['a', 'b']);
      });

      it('opens each picked file it can read and names each other one', async () => {
        await harness.writeFile(A, 'a');
        await harness.writeFile(B, 'b');
        harness.pickNext(A, 'gone.uml.yaml', B, 'lost.uml.yaml');
        const failed = vi.fn<(error: HostError) => void>();
        const opened = await host.open({ filters: FILTERS, multiple: true, failed });
        expect(opened?.map((file) => file.content)).toEqual(['a', 'b']);
        const messages = failed.mock.calls.map(([error]) => error.message);
        expect(messages).toHaveLength(2);
        expect(messages[0]).toContain('gone.uml.yaml');
        expect(messages[1]).toContain('lost.uml.yaml');
        expect(failed.mock.calls[0]?.[0]).toMatchObject({ name: 'HostError', code: 'not-found' });
      });

      it('answers a cancelled open dialog with null', async () => {
        harness.cancelNextDialog();
        await expect(host.open({ filters: FILTERS })).resolves.toBeNull();
      });

      // Whether there is a save dialog is known only to the harness, which exists only inside a test.
      it('answers a cancelled save dialog with null or false and writes nothing', async (test) => {
        test.skip(harness.savesWithoutDialog === true);
        harness.cancelNextDialog();
        await expect(host.saveAs(A, 'x')).resolves.toBeNull();
        harness.cancelNextDialog();
        await expect(
          host.exportFiles([{ name: 'a.svg', mediaType: 'image/svg+xml', content: '<svg/>' }]),
        ).resolves.toBe(false);
        expect(await harness.readFile(A)).toBeUndefined();
      });

      it('saves as a new file', async () => {
        const ref = await host.saveAs(A, 'new');
        expect(ref?.name).toBe(A);
        expect(await harness.readFile(A)).toBe('new');
      });

      it('exports files', async () => {
        await expect(
          host.exportFiles([{ name: 'a.svg', mediaType: 'image/svg+xml', content: '<svg/>' }]),
        ).resolves.toBe(true);
      });

      it('reports a failed write and leaves the file as it was', async () => {
        await harness.writeFile(A, 'old');
        harness.failNextWrite('no-space');
        await failsWith(host.saveAs(A, 'new'), 'no-space');
        expect(await harness.readFile(A)).toBe('old');
      });
    });

    describe.skipIf(!has('save-in-place'))('save in place', () => {
      it('writes the file and gives a ref that saves again', async () => {
        const { ref } = await openFile(A, 'one');
        const saved = await host.save(ref, 'two');
        await host.save(saved, 'three');
        expect(await harness.readFile(A)).toBe('three');
      });

      it('does not overwrite a file that changed on disk', async () => {
        const { ref } = await openFile(A, 'one');
        await harness.writeFile(A, 'theirs');
        await failsWith(host.save(ref, 'mine'), 'changed-on-disk');
        expect(await harness.readFile(A)).toBe('theirs');
      });

      it('overwrites a changed file when told to, and saves again from there', async () => {
        const { ref } = await openFile(A, 'one');
        await harness.writeFile(A, 'theirs');
        const saved = await host.save(ref, 'mine', { overwrite: true });
        expect(await harness.readFile(A)).toBe('mine');
        await host.save(saved, 'more');
        expect(await harness.readFile(A)).toBe('more');
      });

      it('reports a failed write, keeps the file and lets the same ref try again', async () => {
        const { ref } = await openFile(A, 'one');
        harness.failNextWrite('no-space');
        await failsWith(host.save(ref, 'two'), 'no-space');
        expect(await harness.readFile(A)).toBe('one');
        await host.save(ref, 'two');
        expect(await harness.readFile(A)).toBe('two');
      });
    });

    describe.skipIf(!has('watch'))('watch', () => {
      it('reports changes by others until stopped', async () => {
        const { ref } = await openFile(A, 'one');
        const changed = vi.fn<() => void>();
        const stop = host.watch(ref, changed);
        await harness.writeFile(A, 'two');
        await vi.waitFor(() => expect(changed).toHaveBeenCalled());
        stop();
        changed.mockClear();
        await harness.writeFile(A, 'three');
        expect(changed).not.toHaveBeenCalled();
      });

      it.skipIf(!has('save-in-place'))('does not report its own save', async () => {
        const { ref } = await openFile(A, 'one');
        const changed = vi.fn<() => void>();
        const stop = host.watch(ref, changed);
        await host.save(ref, 'two');
        expect(changed).not.toHaveBeenCalled();
        stop();
      });

      it('reads the file as it is now, with a ref that can be saved', async () => {
        const { ref } = await openFile(A, 'one');
        await harness.writeFile(A, 'two');
        const read = await host.read(ref);
        expect(read.content).toBe('two');
        expect(read.ref.name).toBe(A);
        if (has('save-in-place')) await host.save(read.ref, 'three');
      });
    });

    describe.skipIf(!has('open-requests'))('open requests', () => {
      it('passes on requested files until stopped', async () => {
        await harness.writeFile(A, 'one');
        const open = vi.fn<(file: OpenedFile) => void>();
        const stop = host.onOpenRequest(open);
        await harness.requestOpen(A);
        await vi.waitFor(() => expect(open).toHaveBeenCalledOnce());
        expect(open.mock.lastCall?.[0].content).toBe('one');
        stop();
        await harness.requestOpen(A);
        expect(open).toHaveBeenCalledOnce();
      });
    });

    describe.skipIf(!has('recent-files'))('recent files', () => {
      it('lists opened files once, the newest first, and opens them again', async () => {
        await openFile(A, 'a');
        await openFile(B, 'b');
        await openFile(A, 'a');
        const recent = await host.recentFiles();
        expect(recent.map((file) => file.name)).toEqual([A, B]);
        await expect(host.openRecent(recent[1]!)).resolves.toMatchObject({ content: 'b' });
      });

      it('lists the last ten', async () => {
        for (let n = 0; n < 12; n++) await openFile(`${n}.uml.yaml`, 'x');
        const names = (await host.recentFiles()).map((file) => file.name);
        expect(names).toHaveLength(10);
        expect(names[0]).toBe('11.uml.yaml');
      });

      it('forgets a file that is gone', async () => {
        await openFile(A, 'a');
        const [recent] = await host.recentFiles();
        await harness.removeFile!(A);
        await failsWith(host.openRecent(recent!), 'not-found');
        await expect(host.recentFiles()).resolves.toEqual([]);
      });

      it('opens only a file of the list', async () => {
        await harness.writeFile(B, 'b');
        await failsWith(host.openRecent({ id: B, name: B }), 'denied');
        await expect(host.recentFiles()).resolves.toEqual([]);
      });
    });

    describe.skipIf(!has('file-session'))('file session', () => {
      it('stores the tabs and opens each again by its token', async () => {
        const session = host.fileSession!;
        const a = await session.token((await openFile(A, 'a')).ref);
        const b = await session.token((await openFile(B, 'b')).ref);
        await session.write([{ token: b }, { token: a, draft: 'd' }], a);
        const stored = await session.read();
        expect(stored.files).toEqual([
          { token: b, name: B },
          { token: a, draft: 'd', name: A },
        ]);
        expect(stored.active).toBe(a);
        await harness.writeFile(A, 'changed');
        await expect(session.open(a)).resolves.toMatchObject({ content: 'changed' });
        await session.write([], null);
        await expect(session.read()).resolves.toEqual({ files: [], active: null });
      });

      it('opens and stores only files the user chose', async () => {
        const session = host.fileSession!;
        await harness.writeFile(B, 'b');
        await expect(session.open(B)).rejects.toMatchObject({ code: 'denied' });
        await expect(session.write([{ token: B }], null)).rejects.toMatchObject({ code: 'denied' });
      });

      it('fails with not-found for a file that is gone', async () => {
        const session = host.fileSession!;
        const token = await session.token((await openFile(A, 'a')).ref);
        await harness.removeFile!(A);
        await expect(session.open(token)).rejects.toMatchObject({ code: 'not-found' });
      });
    });

    describe.skipIf(!has('folders'))('folders', () => {
      const PATTERNS = ['*.uml.yaml'];
      /** Names of a listing, a folder with its entries. */
      const names = (folder: FolderEntry): unknown[] =>
        folder.entries.map((entry) =>
          entry.kind === 'file' ? entry.name : [entry.name, ...names(entry)],
        );

      async function pick(folder: string) {
        harness.pickNextFolder!(folder);
        const picked = await host.openFolder();
        if (!picked) throw new Error(`${folder} was not opened`);
        return picked;
      }

      async function files(...paths: string[]) {
        for (const path of paths) await harness.writeFile(path, path);
      }

      it('lists the diagrams and the folders that hold one, without the skipped ones', async () => {
        await files(
          'p/A.UML.YAML',
          'p/notes.yaml',
          'p/sub/deep/b.uml.yaml',
          'p/empty/readme.md',
          'p/.hidden/c.uml.yaml',
          'p/.d.uml.yaml',
          'p/node_modules/e.uml.yaml',
          'p/target/f.uml.yaml',
        );
        const { root, cut } = await host.listFolder(await pick('p'), PATTERNS);
        expect(root.name).toBe('p');
        expect(names(root)).toEqual([['sub', ['deep', 'b.uml.yaml']], 'A.UML.YAML']);
        expect(cut).toBeUndefined();
      });

      it('opens a listed file, whose key stays its key and that of its open ref', async () => {
        await files('p/a.uml.yaml');
        const folder = await pick('p');
        const [first] = (await host.listFolder(folder, PATTERNS)).root.entries as FileEntry[];
        const opened = await host.openEntry(first!);
        expect(opened.content).toBe('p/a.uml.yaml');
        expect(opened.ref.name).toBe('a.uml.yaml');
        expect(opened.ref.key).toBe(first!.key);
        const [again] = (await host.listFolder(folder, PATTERNS)).root.entries as FileEntry[];
        expect(again!.key).toBe(first!.key);
      });

      it.skipIf(!has('recent-files'))('keeps a listed file among the recent ones', async () => {
        await files('p/a.uml.yaml');
        const [first] = (await host.listFolder(await pick('p'), PATTERNS)).root.entries;
        await host.openEntry(first as FileEntry);
        expect((await host.recentFiles()).map((file) => file.name)).toEqual(['a.uml.yaml']);
      });

      it.skipIf(!has('file-session'))('opens a listed file again by its token', async () => {
        await files('p/a.uml.yaml', 'p/sub/a.uml.yaml');
        const { root } = await host.listFolder(await pick('p'), PATTERNS);
        const [sub, top] = root.entries as [FolderEntry, FileEntry];
        const session = host.fileSession!;
        const first = await host.openEntry(top);
        const second = await host.openEntry(sub.entries[0] as FileEntry);
        const a = await session.token(first.ref);
        const b = await session.token(second.ref);
        expect(a).not.toBe(b);
        await session.write([{ token: a }, { token: b }], a);
        expect((await session.read()).files).toEqual([
          { token: a, name: 'a.uml.yaml' },
          { token: b, name: 'a.uml.yaml' },
        ]);
        await expect(session.open(a)).resolves.toMatchObject({
          ref: { name: 'a.uml.yaml', key: first.ref.key },
          content: 'p/a.uml.yaml',
        });
        await expect(session.open(b)).resolves.toMatchObject({
          ref: { name: 'a.uml.yaml', key: second.ref.key },
          content: 'p/sub/a.uml.yaml',
        });
      });

      it('makes a new file, opens it and replaces none', async () => {
        await files('p/sub/b.uml.yaml');
        const folder = await pick('p');
        const [sub] = (await host.listFolder(folder, PATTERNS)).root.entries as FolderEntry[];
        const made = await host.createFile(sub!, 'a.uml.yaml', 'new', PATTERNS);
        expect(made.ref.name).toBe('a.uml.yaml');
        expect(made.content).toBe('new');
        expect(await harness.readFile('p/sub/a.uml.yaml')).toBe('new');
        const taken = host.createFile(sub!, 'b.uml.yaml', 'mine', PATTERNS);
        await expect(taken).rejects.toMatchObject({ name: 'HostError' });
        expect(await harness.readFile('p/sub/b.uml.yaml')).toBe('p/sub/b.uml.yaml');
      });

      it.skipIf(!has('folder-edit'))(
        'renames a listed file, whose open ref saves to the new name',
        async () => {
          await files('p/a.uml.yaml');
          const folder = await pick('p');
          const [a] = (await host.listFolder(folder, PATTERNS)).root.entries as FileEntry[];
          const open = await host.openEntry(a!);
          const ref = await host.renameFile(a!, 'b.uml.yaml', PATTERNS, open.ref);
          expect(ref!.name).toBe('b.uml.yaml');
          expect(await harness.readFile('p/a.uml.yaml')).toBeUndefined();
          await host.save(ref!, 'saved');
          expect(await harness.readFile('p/b.uml.yaml')).toBe('saved');
          expect(await harness.readFile('p/a.uml.yaml')).toBeUndefined();
          const [b] = (await host.listFolder(folder, PATTERNS)).root.entries as FileEntry[];
          expect(b!.key).toBe(ref!.key);
          await expect(host.renameFile(b!, 'c.uml.yaml', PATTERNS)).resolves.toBeNull();
          expect(await harness.readFile('p/c.uml.yaml')).toBe('saved');
        },
      );

      it.skipIf(!has('folder-edit'))('renames no file over another one', async () => {
        await files('p/a.uml.yaml', 'p/b.uml.yaml');
        const [a] = (await host.listFolder(await pick('p'), PATTERNS)).root.entries as FileEntry[];
        const taken = host.renameFile(a!, 'b.uml.yaml', PATTERNS);
        await expect(taken).rejects.toMatchObject({ name: 'HostError' });
        expect(await harness.readFile('p/a.uml.yaml')).toBe('p/a.uml.yaml');
        expect(await harness.readFile('p/b.uml.yaml')).toBe('p/b.uml.yaml');
      });

      it.skipIf(!has('folder-edit'))('moves a listed file out of the folder', async () => {
        await files('p/a.uml.yaml', 'p/b.uml.yaml');
        const folder = await pick('p');
        const [a] = (await host.listFolder(folder, PATTERNS)).root.entries as FileEntry[];

        await host.deleteFile(a!);

        expect(await harness.readFile('p/a.uml.yaml')).toBeUndefined();
        expect(await harness.readFile('p/b.uml.yaml')).toBe('p/b.uml.yaml');
        expect(names((await host.listFolder(folder, PATTERNS)).root)).toEqual(['b.uml.yaml']);
        await expect(host.deleteFile(a!)).rejects.toMatchObject({ code: 'not-found' });
      });

      it.skipIf(!has('folder-edit') || !has('recent-files'))(
        'takes a deleted file off the recent files',
        async () => {
          await files('p/a.uml.yaml');
          const [a] = (await host.listFolder(await pick('p'), PATTERNS)).root.entries;
          await host.openEntry(a as FileEntry);

          await host.deleteFile(a as FileEntry);

          await expect(host.recentFiles()).resolves.toEqual([]);
        },
      );

      it('lists a folder of a listing', async () => {
        await files('p/sub/b.uml.yaml');
        const [sub] = (await host.listFolder(await pick('p'), PATTERNS)).root.entries;
        const listing = await host.listFolder(sub as FolderEntry, PATTERNS);
        expect(names(listing.root)).toEqual(['b.uml.yaml']);
      });

      it('refuses an entry that was never listed', async () => {
        const never = host.openEntry({ kind: 'file', name: 'x.uml.yaml', key: '999' });
        await expect(never).rejects.toMatchObject({ name: 'HostError', code: 'denied' });
      });

      it('keeps the folder picked last, also when the next dialog is cancelled', async () => {
        await expect(host.lastFolder()).resolves.toBeNull();
        await files('p/a.uml.yaml');
        await pick('p');
        harness.cancelNextDialog();
        await expect(host.openFolder()).resolves.toBeNull();
        await expect(host.lastFolder()).resolves.toMatchObject({ name: 'p' });
      });

      it('forgets a folder that is gone', async () => {
        await files('p/a.uml.yaml');
        await pick('p');
        await harness.removeFolder!('p');
        await expect(host.lastFolder()).resolves.toBeNull();
      });
    });

    describe.skipIf(!has('linked-files'))('linked files', () => {
      const PATTERNS = ['*.uml.yaml'];
      const refused = { name: 'HostError', code: 'denied' };
      /** The file that holds the reference. */
      const holder = async (file: string) =>
        harness.openDocument ? harness.openDocument(file, 'a') : (await openFile(file, 'a')).ref;
      const openLinked = async (ref: FileRef, path: string) =>
        (await host.openLinked(ref, path, PATTERNS)) ?? harness.shown?.();

      it('opens a file beside the open one or below it, not one of that name elsewhere', async () => {
        await harness.writeFile(B, 'elsewhere');
        await harness.writeFile(`p/${B}`, 'beside');
        await harness.writeFile('p/sub/C.UML.YAML', 'below');
        const ref = await holder(`p/${A}`);
        await expect(openLinked(ref, B)).resolves.toMatchObject({
          ref: { name: B },
          content: 'beside',
        });
        await expect(openLinked(ref, './sub/C.UML.YAML')).resolves.toMatchObject({
          content: 'below',
        });
      });

      it.skipIf(!has('files'))('gives a file the key it has when the user opens it', async () => {
        const picked = await openFile(`p/${B}`, 'b');
        const { ref } = await openFile(`p/${A}`, 'a');
        const linked = await host.openLinked(ref, B, PATTERNS);
        expect(picked.ref.key).toEqual(expect.any(String));
        expect(linked!.ref.key).toBe(picked.ref.key);
      });

      it.skipIf(!has('recent-files'))('keeps a linked file among the recent ones', async () => {
        await harness.writeFile(`p/${B}`, 'b');
        const { ref } = await openFile(`p/${A}`, 'a');
        await host.openLinked(ref, B, PATTERNS);
        expect((await host.recentFiles()).map((file) => file.name)).toEqual([B, A]);
      });

      it('opens nothing above a file that is in no opened folder', async () => {
        await harness.writeFile(`p/${B}`, 'b');
        const ref = await holder(`p/sub/${A}`);
        await expect(host.openLinked(ref, `../${B}`, PATTERNS)).rejects.toMatchObject(refused);
      });

      it.skipIf(!has('folders'))('reaches all of the opened folder and nothing above', async () => {
        await harness.writeFile(`p/${B}`, 'top');
        await harness.writeFile(`p/sub/${A}`, 'a');
        await harness.writeFile(`secret-${B}`, 'outside');
        harness.pickNextFolder!('p');
        const { root } = await host.listFolder((await host.openFolder())!, PATTERNS);
        const sub = root.entries.find((entry) => entry.kind === 'folder')!;
        const { ref } = await host.openEntry(sub.entries[0] as FileEntry);
        await expect(host.openLinked(ref, `../${B}`, PATTERNS)).resolves.toMatchObject({
          content: 'top',
        });
        // Whether there is such a file outside is not told.
        for (const path of [`../../secret-${B}`, `../../none-${B}`]) {
          await expect(host.openLinked(ref, path, PATTERNS)).rejects.toMatchObject(refused);
        }
      });

      it('refuses what is no relative path to a diagram, and says when a file is missing', async () => {
        await harness.writeFile('p/notes.txt', 'x');
        const ref = await holder(`p/${A}`);
        const paths = ['', `/p/${A}`, `file:${A}`, `https://x.test/${A}`, `C:\\${A}`];
        for (const path of [...paths, `\\\\host\\${A}`, 'notes.txt']) {
          await expect(host.openLinked(ref, path, PATTERNS)).rejects.toMatchObject(refused);
        }
        await failsWith(host.openLinked(ref, 'gone.uml.yaml', PATTERNS), 'not-found');
      });
    });

    describe.skipIf(!has('drafts'))('drafts', () => {
      it('writes, replaces and removes drafts by id', async () => {
        const drafts = host.drafts!;
        const draft = { id: '1', name: A, content: 'one', savedAt: '2026-01-01T00:00:00Z' };
        await drafts.write(draft);
        await drafts.write({ ...draft, content: 'two' });
        await expect(drafts.list()).resolves.toEqual([{ ...draft, content: 'two' }]);
        await drafts.remove('1');
        await expect(drafts.list()).resolves.toEqual([]);
      });

      it('gives a window the draft it claims, also a second time', async () => {
        const drafts = host.drafts!;
        await expect(drafts.claim('claimed')).resolves.toBe(true);
        await expect(drafts.claim('claimed')).resolves.toBe(true);
        drafts.release('claimed');
      });
    });

    describe.skipIf(!has('clipboard-image'))('clipboard image', () => {
      it('copies an image', async () => {
        await expect(host.copy({ image: new Uint8Array([1]) })).resolves.toBeUndefined();
      });

      it('takes an image that is still on its way, and fails with what fails it', async () => {
        const later = Promise.resolve(new Uint8Array([1]));
        await expect(host.copy({ image: later })).resolves.toBeUndefined();
        const never = Promise.reject<Uint8Array>(new Error('No picture.'));
        await expect(host.copy({ image: never })).rejects.toThrow('No picture.');
      });
    });

    describe.skipIf(!has('native-menu'))('native menu', () => {
      it('takes commands', () => {
        const command = { id: 'x', label: 'X', group: 'File', run: () => {} } as const;
        expect(() => host.setCommands([command])).not.toThrow();
      });
    });

    describe.skipIf(!has('document-session'))('document session', () => {
      it('takes an edit made on the current version', async () => {
        const session = host.session!;
        const { version } = await session.read();
        const edited = await session.edit('mine', version);
        expect(edited.text).toBe('mine');
        expect(edited.version).not.toBe(version);
        await expect(session.read()).resolves.toEqual(edited);
      });

      it('reports changes by others and refuses an edit made on an old version', async () => {
        const session = host.session!;
        const { version } = await session.read();
        const changed = vi.fn<() => void>();
        const stop = session.onChange(changed);
        await harness.changeDocument('theirs');
        await vi.waitFor(() => expect(changed).toHaveBeenCalled());
        await failsWith(session.edit('mine', version), 'changed-on-disk');
        await expect(session.read()).resolves.toMatchObject({ text: 'theirs' });
        stop();
        changed.mockClear();
        await harness.changeDocument('again');
        expect(changed).not.toHaveBeenCalled();
      });
    });

    describe('what it never can', () => {
      const ref: FileRef = { name: A };
      const refused: readonly (readonly [HostAbility, string, () => unknown])[] = [
        ['files', 'open', () => host.open({ filters: FILTERS })],
        ['files', 'saveAs', () => host.saveAs(A, 'x')],
        ['files', 'exportFiles', () => host.exportFiles([])],
        ['save-in-place', 'save', () => host.save(ref, 'x')],
        ['watch', 'watch', () => host.watch(ref, () => {})],
        ['watch', 'read', () => host.read(ref)],
        ['open-requests', 'onOpenRequest', () => host.onOpenRequest(() => {})],
        ['recent-files', 'recentFiles', () => host.recentFiles()],
        ['recent-files', 'openRecent', () => host.openRecent({ id: A, name: A })],
        ['folders', 'openFolder', () => host.openFolder()],
        ['folders', 'lastFolder', () => host.lastFolder()],
        ['folders', 'listFolder', () => host.listFolder({ name: A }, [])],
        ['folders', 'openEntry', () => host.openEntry({ kind: 'file', name: A, key: '0' })],
        ['folders', 'createFile', () => host.createFile({ name: A }, A, '', [])],
        [
          'folder-edit',
          'renameFile',
          () => host.renameFile({ kind: 'file', name: A, key: '0' }, B, []),
        ],
        ['folder-edit', 'deleteFile', () => host.deleteFile({ kind: 'file', name: A, key: '0' })],
        ['linked-files', 'openLinked', () => host.openLinked(ref, B, [])],
        ['clipboard-image', 'copy of an image', () => host.copy({ image: new Uint8Array() })],
        ['native-menu', 'setCommands', () => host.setCommands([])],
        ['print', 'print', () => host.print({ svg: '<svg/>', css: '' })],
      ];

      for (const [ability, label, call] of refused) {
        it.skipIf(has(ability))(`refuses ${label}`, async () => {
          // Some calls throw at once, the others reject.
          await expect(async () => await call()).rejects.toThrow(HostUnsupportedError);
        });
      }
    });
  });
}
