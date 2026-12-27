import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { type C4Diagram, parseC4Diagram } from '@gravionlabs/cartouche-c4';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { c4DiagramEditor } from './c4-diagram-editor';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const SAMPLE = `kind: c4-diagram
version: 1
name: Shop
elements:
  - id: customer
    type: person
    name: Customer
  - id: platform
    type: boundary
    name: Platform
  - id: web
    type: container
    name: Web
    technology: Angular
    parent: platform
  - id: db
    type: container
    name: Orders
    shape: database
    parent: platform
  - id: pay
    name: Payments
  - id: empty
    type: boundary
    name: Later
relations:
  - id: uses
    from: customer
    to: web
    text: orders
  - id: charges
    from: web
    to: pay
`;

describe('C4 diagram inspector', () => {
  let element: HTMLElement;
  let document_: OpenDocument;

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(c4DiagramEditor),
      ],
    });
    element = TestBed.createComponent(Shell).nativeElement;
    // In the page, so that fields can have the focus.
    document.body.append(element);
    await c4DiagramEditor.load();
    document_ = await TestBed.inject(DocumentRegistry).open(c4DiagramEditor, {
      model: parseC4Diagram(SAMPLE),
      name: 'Shop',
    });
    await settle();
  });
  afterEach(() => element.remove());

  const model = () => document_.store.model() as C4Diagram;
  const item = (id: string) => model().elements.find((e) => e.id === id)!;
  const relation = (id: string) => model().relations.find((r) => r.id === id)!;
  const select = async (id: string) => {
    document_.injector.get(Selection).set([id]);
    await settle();
  };
  const inspector = () => element.querySelector<HTMLElement>('cx-c4-inspector')!;
  const field = (name: string) => inspector().querySelector<HTMLInputElement>(`[name="${name}"]`)!;
  const change = async (name: string, value: string) => {
    const input = field(name);
    input.value = value;
    input.dispatchEvent(new Event('change'));
    await settle();
  };
  const click = async (target: Element) => {
    (target as HTMLElement).click();
    await settle();
  };
  const options = (name: string) =>
    [...field(name).querySelectorAll('option')].map((o) => o.textContent!.trim());
  const enabled = (name: string) =>
    [...field(name).querySelectorAll('option')].filter((o) => !o.disabled).map((o) => o.value);
  const said = () => inspector().querySelector('.announcement')!.textContent;
  const swatch = (name: string) =>
    inspector().querySelector(`cx-color-swatches [aria-label="${name}"]`)!;
  /** Each change can be taken back on its own. */
  const oneUndoStep = async (act: () => Promise<unknown>) => {
    const before = model();
    await act();
    const after = model();
    expect(after).not.toBe(before);
    document_.store.undo();
    expect(model()).toBe(before);
    document_.store.redo();
    expect(model()).toBe(after);
    await settle();
  };

  it('edits the type, name, description, color and external of an element', async () => {
    await select('pay');
    await oneUndoStep(() => change('name', 'Bank'));
    await oneUndoStep(() => change('description', 'Takes money.'));
    await oneUndoStep(() => click(swatch('red')));
    await oneUndoStep(() => click(field('external')));
    await oneUndoStep(() => change('type', 'person'));
    expect(item('pay')).toEqual({
      id: 'pay',
      type: 'person',
      name: 'Bank',
      description: 'Takes money.',
      color: 'red',
      external: true,
    });
    expect(field('external').checked).toBe(true);

    await oneUndoStep(() => click(field('external')));
    await oneUndoStep(() => change('description', ' '));
    await oneUndoStep(() => click(swatch('Default')));
    expect(item('pay')).toEqual({ id: 'pay', type: 'person', name: 'Bank' });
  });

  it('keeps a name that is emptied', async () => {
    await select('pay');
    const before = model();
    await change('name', ' ');
    expect(model()).toBe(before);
    expect(field('name').value).toBe('Payments');
  });

  it('edits technology and shape of a container, and only of one', async () => {
    await select('pay');
    expect(field('technology')).toBeNull();
    expect(field('shape')).toBeNull();

    await select('web');
    expect(options('shape')).toEqual(['Application', 'Database', 'Queue']);
    expect(field('shape').value).toBe('application');
    await oneUndoStep(() => change('technology', 'React'));
    await oneUndoStep(() => change('shape', 'queue'));
    expect(item('web')).toMatchObject({ technology: 'React', shape: 'queue' });
    await oneUndoStep(() => change('shape', 'application'));
    await oneUndoStep(() => change('technology', ''));
    expect(item('web').shape).toBeUndefined();
    expect(item('web').technology).toBeUndefined();
  });

  it('drops technology and shape with the type, in one undo step', async () => {
    document_.store.apply(() => ({
      ...model(),
      elements: model().elements.map((e) => (e.id === 'db' ? { ...e, technology: 'SQL' } : e)),
    }));
    await select('db');
    const before = model();
    await change('type', 'system');
    expect(item('db')).toEqual({ id: 'db', type: 'system', name: 'Orders', parent: 'platform' });
    expect(field('technology')).toBeNull();
    expect(field('shape')).toBeNull();
    document_.store.undo();
    expect(model()).toBe(before);
  });

  it('says that the relations are gone of what becomes a boundary', async () => {
    await select('web');
    await oneUndoStep(() => change('type', 'boundary'));
    expect(model().relations).toEqual([]);
    expect(said()).toBe('2 relations removed');
  });

  it('keeps the type of a boundary with content, and says why', async () => {
    await select('platform');
    expect(enabled('type')).toEqual(['boundary']);
    const hint = document.getElementById(field('type').getAttribute('aria-describedby')!)!;
    expect(hint.textContent).toContain('cannot get another type');
    const before = model();
    await change('type', 'system');
    expect(model()).toBe(before);

    await select('empty');
    expect(enabled('type')).toEqual(['person', 'system', 'container', 'boundary']);
    expect(field('type').getAttribute('aria-describedby')).toBeNull();
    expect(inspector().querySelector('.hint')).toBeNull();
    await oneUndoStep(() => change('type', 'system'));
  });

  it('edits both ends, the text and the technology of a relation', async () => {
    await select('uses');
    await oneUndoStep(() => change('from', 'pay'));
    await oneUndoStep(() => change('to', 'db'));
    await oneUndoStep(() => change('text', 'reads'));
    await oneUndoStep(() => change('technology', 'SQL'));
    expect(relation('uses')).toEqual({
      id: 'uses',
      from: 'pay',
      to: 'db',
      text: 'reads',
      technology: 'SQL',
    });
    await oneUndoStep(() => change('text', ''));
    await oneUndoStep(() => change('technology', ' '));
    expect(relation('uses')).toEqual({ id: 'uses', from: 'pay', to: 'db' });
  });

  it('offers no boundary and not the other end for an end', async () => {
    await select('uses');
    expect(options('from')).toEqual(['Customer', 'Orders', 'Payments']);
    expect(options('to')).toEqual(['Web', 'Orders', 'Payments']);
  });

  it('shows an end of a file that does not fit, and lets it be repaired', async () => {
    document_.store.apply(() => ({
      ...model(),
      relations: [{ id: 'broken', from: 'platform', to: 'pay' }],
    }));
    await select('broken');
    expect(field('from').value).toBe('platform');
    expect(enabled('from')).not.toContain('platform');
    await oneUndoStep(() => change('from', 'web'));
    expect(relation('broken').from).toBe('web');
  });

  it('keeps the focus on the field', async () => {
    for (const [id, name, value] of [
      ['web', 'name', 'Shop web'],
      ['web', 'technology', 'Vue'],
      ['web', 'description', 'Pages.'],
      ['web', 'shape', 'queue'],
      ['web', 'type', 'system'],
      ['charges', 'from', 'db'],
      ['charges', 'to', 'customer'],
      ['charges', 'text', 'pays'],
      ['charges', 'technology', 'HTTPS'],
    ] as const) {
      await select(id);
      const input = field(name);
      input.focus();
      const before = model();
      await change(name, value);
      expect(model()).not.toBe(before);
      expect(field(name)).toBe(input);
      expect(document.activeElement).toBe(input);
    }
    await select('web');
    for (const target of [field('external'), swatch('red')] as HTMLElement[]) {
      target.focus();
      await click(target);
      expect(document.activeElement).toBe(target);
    }
  });

  it('leaves fields nobody typed in as they are', async () => {
    document_.store.apply(() => ({
      ...model(),
      elements: model().elements.map((e) =>
        e.id === 'web' ? { ...e, description: 'Two\nlines.\n' } : e,
      ),
    }));
    const before = model();
    for (const [id, names] of [
      ['web', ['name', 'technology', 'description']],
      ['uses', ['text', 'technology']],
    ] as const) {
      await select(id);
      // As saving with the keyboard does.
      for (const name of names) field(name).dispatchEvent(new Event('change'));
    }
    await settle();
    expect(model()).toBe(before);
  });

  it('shows what is stored after a change while the document is locked', async () => {
    await select('web');
    const before = model();
    const unlock = document_.store.lock();
    await change('technology', 'React');
    await click(field('external'));
    unlock();
    expect(model()).toBe(before);
    expect(field('technology').value).toBe('Angular');
    expect(field('external').checked).toBe(false);
  });
});
