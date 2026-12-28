import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { type DiagramEditorKind, provideEditorKinds } from '../documents/editor-kind';
import { boxEditor } from '../documents/testing-kind';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { THEME_STORAGE_KEY } from '../theme/theme';
import { NewDocuments } from './file-actions';
import { LAST_KIND_STORAGE_KEY } from './last-kind';
import { NARROW_QUERY, type NewChoice, NewDialog } from './new-dialog';
import { MemoryStorage, provideMemoryStorage } from '../testing/memory-storage';

const kindCalled = (id: string, samples: readonly string[] = []): DiagramEditorKind => ({
  ...boxEditor,
  id,
  label: `${id} diagram`,
  description: `About ${id}.`,
  samples: samples.map((name) => ({
    id: name,
    name,
    description: `The ${name}.`,
    load: async () => `${name}\nx`,
  })),
});

const KINDS = [
  kindCalled('first', ['one', 'two']),
  kindCalled('second', ['three']),
  kindCalled('third'),
];

describe('NewDialog', () => {
  let element: HTMLElement;
  let chosen: NewChoice[];

  const settle = () => TestBed.inject(ApplicationRef).whenStable();

  async function open(kinds: readonly DiagramEditorKind[] = KINDS): Promise<void> {
    TestBed.configureTestingModule({
      providers: [
        provideMemoryStorage(storage),
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(...kinds),
      ],
    });
    const fixture = TestBed.createComponent(NewDialog);
    chosen = [];
    fixture.componentInstance.chosen.subscribe((choice) => chosen.push(choice));
    element = fixture.nativeElement;
    document.body.append(element);
    await settle();
  }

  const all = (selector: string) => [...element.querySelectorAll<HTMLElement>(selector)];
  const tabs = () => all('[role=tab]');
  const selected = () => all('[role=tab][aria-selected=true]').map((tab) => tab.dataset['kind']);
  const samples = () => all('[data-start=sample] strong').map((name) => name.textContent);
  const press = async (key: string, init: KeyboardEventInit = {}) => {
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
    );
    await settle();
  };

  let storage: MemoryStorage;

  beforeEach(() => (storage = new MemoryStorage()));
  afterEach(() => {
    vi.unstubAllGlobals();
    TestBed.resetTestingModule();
    document.body.replaceChildren();
  });

  it('lists the kinds and shows the chosen one only', async () => {
    await open();

    expect(tabs().map((tab) => tab.textContent?.trim())).toEqual([
      'First diagram',
      'Second diagram',
      'Third diagram',
    ]);
    expect(selected()).toEqual(['first']);
    expect(element.querySelector('[role=tabpanel] p')?.textContent).toBe('About first.');
    expect(samples()).toEqual(['one', 'two']);

    tabs()[1]!.click();
    await settle();

    expect(selected()).toEqual(['second']);
    expect(element.querySelector('[role=tabpanel] p')?.textContent).toBe('About second.');
    expect(samples()).toEqual(['three']);
    expect(chosen).toEqual([]);
  });

  it('has the title above the list, in the column beside the chosen kind', async () => {
    await open();

    const dialog = element.querySelector('dialog')!;
    const title = document.getElementById(dialog.getAttribute('aria-labelledby')!)!;
    const list = element.querySelector('[role=tablist]')!;
    expect(title.textContent).toBe('New diagram');
    expect(title.nextElementSibling).toBe(list);
    expect(title.parentElement!.nextElementSibling).toBe(element.querySelector('[role=tabpanel]'));
  });

  it('creates with one click on Empty or on a sample', async () => {
    await open();

    element.querySelector<HTMLElement>('[data-start=empty]')!.click();
    element.querySelector<HTMLElement>('[data-start=sample]')!.click();

    expect(chosen).toEqual([
      { editor: KINDS[0] },
      { editor: KINDS[0], sample: KINDS[0]!.samples![0] },
    ]);
  });

  it.each([
    ['the remembered kind', 'second', 'second'],
    ['the first kind when the remembered one is not registered', 'gone', 'first'],
  ])('opens with %s and focuses it', async (_, remembered, expected) => {
    storage.write(LAST_KIND_STORAGE_KEY, remembered);

    await open();

    expect(selected()).toEqual([expected]);
    expect((document.activeElement as HTMLElement).dataset['kind']).toBe(expected);
  });

  it('opens with the kind that a document was last created of', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideMemoryStorage(storage),
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(...KINDS),
      ],
    });
    await TestBed.inject(NewDocuments).create(KINDS[2]!);
    expect(storage.read(LAST_KIND_STORAGE_KEY)).toBe('third');
    await TestBed.inject(NewDocuments).createSample(KINDS[1]!, KINDS[1]!.samples![0]!);
    TestBed.resetTestingModule();

    await open();

    expect(selected()).toEqual(['second']);
  });

  it('changes the kind with the arrow keys', async () => {
    await open();
    const after = async (key: string) => {
      await press(key);
      expect((document.activeElement as HTMLElement).dataset['kind']).toBe(selected()[0]);
      return selected()[0];
    };

    expect(await after('ArrowDown')).toBe('second');
    expect(await after('ArrowUp')).toBe('first');
    expect(await after('ArrowUp')).toBe('third');
    expect(await after('ArrowRight')).toBe('first');
    expect(await after('End')).toBe('third');
    expect(await after('Home')).toBe('first');
  });

  it('leaves only the chosen kind in the tab order, before the right side', async () => {
    await open();

    expect(tabs().map((tab) => tab.tabIndex)).toEqual([0, -1, -1]);
    const panel = element.querySelector('[role=tabpanel]')!;
    expect(tabs()[0]!.compareDocumentPosition(panel)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('creates an empty document with Enter on a kind, but not with a held key', async () => {
    await open();
    await press('ArrowDown');

    await press('Enter', { repeat: true });
    expect(chosen).toEqual([]);
    await press('Enter');

    expect(chosen).toEqual([{ editor: KINDS[1] }]);
  });

  describe('pictures', () => {
    const picture = { light: '<svg fill="#ffffff"/>', dark: '<svg fill="#8a94ce"/>' };
    const loaded: string[] = [];
    const pictured = (id: string): DiagramEditorKind => ({
      ...kindCalled(id),
      samples: kindCalled(id, [`${id}-sample`]).samples!.map((sample) => ({
        ...sample,
        picture: async () => {
          loaded.push(sample.id);
          return picture;
        },
      })),
    });
    const image = () => element.querySelector<HTMLImageElement>('[data-start=sample] img');
    const drawing = () => decodeURIComponent(image()!.getAttribute('src')!.split(',')[1]!);

    beforeEach(() => (loaded.length = 0));

    it('loads those of a kind only when it is chosen', async () => {
      await open([pictured('first'), pictured('second')]);

      expect(loaded).toEqual(['first-sample']);
      tabs()[1]!.click();
      await settle();

      expect(loaded).toEqual(['first-sample', 'second-sample']);
      expect(drawing()).toBe(picture.light);
    });

    it.each([
      ['light', picture.light],
      ['dark', picture.dark],
      ['high-contrast', '<svg fill="#ffd60a"/>'],
    ])('draws in the colors of the %s theme', async (theme, expected) => {
      storage.write(THEME_STORAGE_KEY, theme);

      await open([pictured('first')]);

      expect(drawing()).toBe(expected);
    });

    it('hides them from screen readers', async () => {
      await open([pictured('first')]);

      expect(image()!.getAttribute('alt')).toBe('');
      expect(image()!.closest('[aria-hidden=true]')).not.toBeNull();
    });

    it.each([
      ['cannot be loaded', () => Promise.reject(new Error('offline'))],
      ['cannot be shown', async () => picture],
    ])('keeps a working tile when one %s', async (_, load) => {
      const kind = kindCalled('first', ['one']);
      const editor = { ...kind, samples: [{ ...kind.samples![0]!, picture: load }] };
      await open([editor]);

      image()?.dispatchEvent(new Event('error'));
      await settle();
      element.querySelector<HTMLElement>('[data-start=sample]')!.click();

      expect(image()).toBeNull();
      expect(samples()).toEqual(['one']);
      expect(chosen).toEqual([{ editor, sample: editor.samples[0] }]);
    });
  });

  it('has a select field instead of the list in a narrow window', async () => {
    let changed = () => {};
    const media = {
      matches: true,
      addEventListener: (_: string, listener: () => void) => (changed = listener),
      removeEventListener: () => {},
    };
    vi.stubGlobal('matchMedia', (query: string) =>
      query === NARROW_QUERY ? media : { ...media, matches: false },
    );
    await open();
    const select = element.querySelector('select')!;

    expect(tabs()).toEqual([]);
    expect(document.activeElement).toBe(select);
    expect(element.querySelector('dialog')!.classList).toContain('narrow');
    expect(element.querySelector('h2')!.nextElementSibling).toBe(select.closest('label'));
    select.value = 'second';
    select.dispatchEvent(new Event('change'));
    await settle();
    expect(samples()).toEqual(['three']);
    await press('Enter');
    expect(chosen).toEqual([{ editor: KINDS[1] }]);

    media.matches = false;
    changed();
    await settle();
    expect(element.querySelector('select')).toBeNull();
    expect(element.querySelector('dialog')!.classList).not.toContain('narrow');
    expect((document.activeElement as HTMLElement).dataset['kind']).toBe('second');
  });
});
