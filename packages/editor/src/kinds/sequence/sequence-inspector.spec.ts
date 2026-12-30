import { ApplicationRef } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { parseSequenceDiagram, type SequenceDiagram } from '@gravionlabs/cartouche-uml';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { HOST_ABILITIES } from '../../host/host';
import { MemoryHost, type MemoryHostOptions } from '../../host/memory-host';
import { provideEditorKinds } from '../../documents/editor-kind';
import { DocumentFiles } from '../../shell/document-files';
import { Shell } from '../../shell/shell';
import { axeFindings } from '../../testing/axe';
import { sequenceEditor } from './index';
import { SAMPLE } from './testing';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const settle = async () => {
  await new Promise((resolve) => setTimeout(resolve, 20));
  await TestBed.inject(ApplicationRef).whenStable();
};

describe('sequence inspector', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let open: OpenDocument;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [{ provide: HOST, useValue: new MemoryHost() }] });
    open = await TestBed.inject(DocumentRegistry).open(sequenceEditor, {
      model: parseSequenceDiagram(`${SAMPLE}notes:\n  - on: c\n    text: a store\n`),
      name: 'Sample',
    });
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    await settle();
  });

  const model = () => open.store.model() as SequenceDiagram;
  const inspector = () => element.querySelector<HTMLElement>('cx-inspector-frame')!;
  const head = () => [
    inspector().querySelector('.heading .kind')!.textContent!.trim(),
    inspector().querySelector('h2')!.textContent!.trim(),
  ];
  const select = async (...ids: string[]) => {
    open.injector.get(Selection).set(ids);
    await settle();
  };
  const fields = (name: string) => [
    ...inspector().querySelectorAll<HTMLInputElement>(`[name="${name}"]`),
  ];
  const change = async (name: string, value: string, index = 0) => {
    const field = fields(name)[index]!;
    field.value = value;
    field.dispatchEvent(new Event('change'));
    await settle();
  };
  const click = async (selector: string) => {
    element.querySelector<HTMLElement>(selector)!.click();
    await settle();
  };
  const check = async (id: string, checked: boolean) => {
    const box = fields('on').find((field) => field.value === id)!;
    if (box.checked !== checked) box.click();
    await settle();
  };
  const fragment = () => model().messages[2];

  it('shows the diagram while nothing is selected, and the card names it', async () => {
    expect(head()).toEqual(['Diagram', 'Sample']);
    expect(element.querySelector<HTMLInputElement>('cx-diagram-details .name')!.value).toBe(
      'Sample',
    );
    await click('cx-diagram-details .toggle');
    expect(element.querySelector('cx-diagram-details textarea')).not.toBeNull();

    await select('a');
    expect(head()).toEqual(['Participant', 'Alice']);
    await click('cx-inspector-frame .close');
    expect(head()).toEqual(['Diagram', 'Sample']);
  });

  it('switches the numbers of the messages, each switch one step of undo', async () => {
    const texts = () =>
      [...element.querySelectorAll('.cx-seq-message .text')].map((e) => e.textContent!.trim());

    fields('numbered')[0]!.click();
    await settle();

    expect(model().numbered).toBe(true);
    expect(texts()).toEqual(['1. hello', '2. think', '3. ok', '4. store', '5. gone']);

    open.store.undo();
    await settle();

    expect(model()).not.toHaveProperty('numbered');
    expect(fields('numbered')[0]!.checked).toBe(false);
    expect(texts()).toEqual(['hello', 'think', 'ok', 'store', 'gone']);
  });

  it('edits the name and kind of a participant', async () => {
    await select('a');
    expect(head()).toEqual(['Participant', 'Alice']);

    await change('name', 'Ann');
    await change('kind', 'boundary');
    await change('name', ' ');

    expect(model().participants[0]).toEqual({ id: 'a', name: 'Ann', kind: 'boundary' });
    expect(fields('name')[0]!.value).toBe('Ann');
  });

  it('edits the text, kind, activation and ends of a message', async () => {
    await select('second');
    expect(head()).toEqual(['Message', 'think']);

    await change('text', 'ponder');
    await change('kind', 'sync');
    fields('activate')[0]!.click();
    await settle();
    await change('from', 'a');
    await change('to', 'c');

    expect(model().messages[1]).toEqual({
      id: 'second',
      from: 'a',
      to: 'c',
      text: 'ponder',
      kind: 'sync',
      activate: true,
    });
  });

  it('keeps the text of a message with Enter', async () => {
    await select('first');
    const field = fields('text')[0]!;
    field.value = 'hi';
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    await settle();

    expect(model().messages[0]).toMatchObject({ text: 'hi' });
  });

  it('edits the operator and the conditions of a fragment, and adds and removes branches', async () => {
    await select('@messages[2]');
    expect(head()).toEqual(['Fragment', 'alt [yes]']);

    await change('operator', 'par');
    await change('label', 'left');
    await change('branch', 'right');
    expect(fragment()).toMatchObject({
      fragment: 'par',
      label: 'left',
      else: [{ label: 'right' }],
    });

    await click('[data-add-branch]');
    expect(fields('branch')).toHaveLength(2);
    await click('[aria-label="Remove branch 2 with its messages"]');
    expect(fragment()).toMatchObject({ else: [{ messages: [] }] });
  });

  it('offers critical for a fragment, and further branches for it', async () => {
    await select('@messages[2]');
    await change('operator', 'critical');
    await click('[data-add-branch]');

    expect(head()).toEqual(['Fragment', 'critical [yes]']);
    expect(fragment()).toMatchObject({
      fragment: 'critical',
      else: [{ label: 'no' }, { messages: [] }],
    });
  });

  it('edits the text and place of a note', async () => {
    await select('@notes[0]');
    expect(head()).toEqual(['Note', 'a store']);

    await change('text', 'keeps');
    await change('text', '');
    await check('b', true);
    await check('c', false);
    await change('after', 'first');

    expect(model().notes).toEqual([{ on: ['b'], after: 'first', text: 'keeps' }]);
    expect(fields('text')[0]!.value).toBe('keeps');
    await change('after', '');
    expect(model().notes).toEqual([{ on: ['b'], text: 'keeps' }]);
  });

  it('chooses the participants of a note, of which one stays', async () => {
    await select('@notes[0]');

    await check('a', true);
    expect(model().notes![0]!.on).toEqual(['a', 'c']);
    expect(element.querySelector('[aria-label="Note over Alice, Carl: a store"]')).not.toBeNull();
    await check('a', false);
    await check('c', false);

    expect(model().notes![0]!.on).toEqual(['c']);
    expect(fields('on').map((box) => box.checked)).toEqual([false, false, true]);
  });

  it('counts several elements and deletes them', async () => {
    await select('a', 'last');
    expect(head()).toEqual(['Selection', '2 elements']);

    await click('cx-inspector-frame .footer button');

    expect(model().participants.map((p) => p.id)).toEqual(['b', 'c']);
  });
});

describe('the entry "Open diagram" of a reference', () => {
  const FILE = 'p/a.uml.yaml';
  const withRef = (file: string) => `${SAMPLE}  - id: login
    ref: Sign in
    over: [a]
    file: ${JSON.stringify(file)}
`;
  let host: MemoryHost;
  let element: HTMLElement;
  let registry: DocumentRegistry;

  /** The reference selected in a diagram opened from its file. */
  const start = async (file: string, options: MemoryHostOptions = {}) => {
    host = new MemoryHost({
      ...options,
      files: { [FILE]: withRef(file), 'p/b.uml.yaml': SAMPLE, 'p/broken.uml.yaml': 'kind: none' },
    });
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: host }, provideEditorKinds(sequenceEditor)],
    });
    registry = TestBed.inject(DocumentRegistry);
    element = TestBed.createComponent(Shell).nativeElement;
    document.body.append(element);
    await openFile(FILE);
    await select();
  };
  const openFile = async (name: string) => {
    host.pickNext(name);
    await TestBed.inject(DocumentFiles).open();
    await settle();
  };
  const select = async () => {
    registry.active()!.injector.get(Selection).set(['login']);
    await settle();
  };
  const entry = () => element.querySelector<HTMLButtonElement>('[data-action="open-linked"]');
  const press = async () => {
    entry()!.click();
    await settle();
  };
  const error = () => element.querySelector('cx-inspector-frame [role="alert"]')?.textContent;
  const names = () => registry.documents().map(({ store }) => store.name());

  afterEach(() => element.remove());

  it('opens the named diagram in a tab, and shows that tab the next time', async () => {
    await start('b.uml.yaml');
    const [first] = registry.documents();

    await press();
    expect(names()).toEqual(['a.uml.yaml', 'b.uml.yaml']);
    expect(registry.active()!.store.name()).toBe('b.uml.yaml');

    registry.activate(first!.id);
    await settle();
    await press();
    expect(names()).toEqual(['a.uml.yaml', 'b.uml.yaml']);
    expect(registry.active()!.store.name()).toBe('b.uml.yaml');
  });

  it.each(['gone.uml.yaml', '../b.uml.yaml', 'broken.uml.yaml'])(
    'says at the reference that %s could not be opened, and changes nothing',
    async (path) => {
      await start(path);
      const { store } = registry.active()!;
      const before = store.model();

      await press();

      expect(error()).toContain(`"${path}" could not be opened: `);
      expect(TestBed.inject(DocumentFiles).messages()).toEqual([]);
      expect(names()).toEqual(['a.uml.yaml']);
      expect(store.model()).toBe(before);
      expect(store.dirty()).toBe(false);
      expect(await axeFindings(element)).toEqual([]);
    },
  );

  it('takes the message away when the reference names another file', async () => {
    await start('gone.uml.yaml');
    await press();

    const field = element.querySelector<HTMLInputElement>('[name="file"]')!;
    field.value = 'b.uml.yaml';
    field.dispatchEvent(new Event('change'));
    await settle();
    expect(error()).toBeUndefined();

    await press();
    expect(names()).toEqual(['a.uml.yaml', 'b.uml.yaml']);
  });

  it.each(['', '/p/b.uml.yaml', 'https://x.test/b.uml.yaml'])(
    'is absent for the file "%s"',
    async (path) => {
      await start(path);
      expect(element.querySelector('[name="file"]')).not.toBeNull();
      expect(entry()).toBeNull();
    },
  );

  it('is absent where the host opens no linked files', async () => {
    await start('b.uml.yaml', {
      abilities: HOST_ABILITIES.filter((a) => a !== 'linked-files' && a !== 'document-session'),
    });
    expect(element.querySelector('[name="file"]')).not.toBeNull();
    expect(entry()).toBeNull();
  });

  it('is absent in a diagram without a file', async () => {
    await start('b.uml.yaml');
    await registry.open(sequenceEditor, {
      model: parseSequenceDiagram(withRef('b.uml.yaml')),
      name: 'New',
    });
    await select();
    expect(element.querySelector('[name="file"]')).not.toBeNull();
    expect(entry()).toBeNull();
  });
});
