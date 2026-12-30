import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { type C4Diagram, layoutC4Diagram, parseC4Diagram } from '@gravionlabs/cartouche-c4';
import { Canvas } from '../../canvas/canvas';
import { GridPreference } from '../../canvas/grid-preference';
import { ViewMode } from '../../canvas/view-mode';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { c4DiagramEditor } from './c4-diagram-editor';
import { C4_SHORTCUTS } from './c4-shortcuts';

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
  - id: platform
    type: boundary
    name: Platform
  - id: web
    type: container
    name: Web
    technology: Angular
    parent: platform
    position: { x: 40, y: 120 }
  - id: db
    type: container
    name: Orders
    shape: database
    description: Keeps the carts
    parent: platform
    position: { x: 360, y: 120 }
  - { id: customer, type: person, name: Customer, position: { x: 900, y: 120 } }
  - { id: bank, name: Bank, position: { x: 900, y: 500 } }
relations:
  - { id: stores, from: web, to: db, text: writes, technology: SQL }
  - { id: pays, from: web, to: bank }
`;

describe('C4 diagram editor with the keyboard', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let registry: DocumentRegistry;
  let document_: OpenDocument;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(c4DiagramEditor),
      ],
    });
    registry = TestBed.inject(DocumentRegistry);
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    // The focus and the keys of the document only work in a page.
    document.body.appendChild(element);
    await settle();
    document_ = await registry.open(c4DiagramEditor, {
      model: parseC4Diagram(SAMPLE),
      name: 'Shop',
    });
    await settle();
    const canvas = fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
    await rendered(canvas);
    await settle();
    flow().focus();
  });

  afterEach(() => element.remove());

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  /** On a busy machine f-flow takes longer than `settle`; before that it takes no input. */
  const rendered = (canvas: Canvas) =>
    vi.waitFor(() => expect(canvas['rendered']()).toBe(true), { timeout: 4000 });
  const flow = () => element.querySelector<HTMLElement>('f-flow')!;
  const press = async (key: string, init: KeyboardEventInit = {}, on: Element = flow()) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    on.dispatchEvent(event);
    await settle();
    return event.defaultPrevented;
  };
  /** As the browser sends it; `text` is what the clipboard holds. */
  const clipboard = async (type: 'copy' | 'cut' | 'paste', text = '') => {
    let data = text;
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', {
      value: { getData: () => data, setData: (_: string, value: string) => (data = value) },
    });
    document.body.dispatchEvent(event);
    await settle();
    return data;
  };
  const alt = (key: string) => press(key, { altKey: true, code: key });
  const model = () => document_.store.model() as C4Diagram;
  const ids = () => model().elements.map((e) => e.id);
  const of = (id: string) => model().elements.find((e) => e.id === id)!;
  const selection = () => document_.injector.get(Selection);
  const select = async (...chosen: string[]) => {
    selection().set(chosen);
    await settle();
  };
  const rect = (id: string) => layoutC4Diagram(model()).elements.get(id)!;
  const field = () => element.querySelector<HTMLTextAreaElement>('textarea.rename')!;
  const said = () => element.querySelector('cx-c4-canvas [role=status]')!.textContent?.trim();
  const canvasSaid = () =>
    [...document.body.querySelectorAll(':scope > [aria-live]')].map((e) => e.textContent).join('');
  /** The field of a new state opens some frames later, after the flow has sorted it in. */
  const naming = () => vi.waitFor(() => expect(document.activeElement).toBe(field() ?? 'field'));
  const type = async (name: string, key = 'Enter') => {
    field().value = name;
    await press(key, {}, field());
  };

  it.each([
    ['customer', 'person', 'Person', 'Customer'],
    ['bank', 'system', 'System', 'Bank'],
  ])('adds beside %s with N an element of its type, named in one undo step', async (...row) => {
    const [beside, kind, word, other] = row;
    const before = model();
    await select(beside);

    await press('n');
    await naming();

    const added = model().elements.at(-1)!;
    expect(added).toMatchObject({ type: kind, name: word });
    expect(added.parent).toBeUndefined();
    expect(said()).toBe(`${word} added beside ${other}. Type its name, then press Enter.`);

    await type('Gateway');

    expect(model().elements.at(-1)!.name).toBe('Gateway');
    expect(document.activeElement).toBe(flow());
    expect(selection().ids()).toEqual([added.id]);
    document_.store.undo();
    expect(model()).toBe(before);
  });

  it('adds beside an element in a boundary into the same one', async () => {
    await select('db');
    await press('n');
    await naming();
    await type('x', 'Escape');

    expect(model().elements.at(-1)).toMatchObject({ type: 'container', parent: 'platform' });
  });

  it('adds nothing with N without one selected element or when locked', async () => {
    const before = model();
    for (const chosen of [[], ['stores'], ['bank', 'db']]) {
      await select(...chosen);
      await press('n');
    }
    await select('bank');
    const unlock = document_.store.lock();
    await press('n');
    unlock();

    expect(model()).toBe(before);
  });

  it('draws a relation with C and Enter, announces it and takes its text', async () => {
    await select('customer');

    await press('c');
    expect(canvasSaid()).toContain('target');
    await press('Enter');

    expect(model().relations).toHaveLength(3);
    const added = model().relations.at(-1)!;
    expect(added).toMatchObject({ from: 'customer' });
    expect(selection().ids()).toEqual([added.id]);
    expect(said()).toMatch(
      /^Relation from Customer to .+ added\. Type its text, then press Enter\.$/,
    );
    await naming();
    await type('orders');

    expect(model().relations.at(-1)!.text).toBe('orders');
    expect(said()).toBe('Text changed');
  });

  it('adds a relation without opening a field in view mode', async () => {
    TestBed.inject(ViewMode).toggle();
    await select('customer');

    await press('c');
    await press('Enter');

    expect(said()).toMatch(/^Relation from Customer to .+ added$/);
    TestBed.inject(ViewMode).toggle();
    await settle();
    expect(field()).toBeNull();
  });

  it.each(['Enter', 'F2'])('edits the text of a selected relation with %s', async (key) => {
    await select('stores');

    await press(key);
    await naming();
    expect(field().value).toBe('writes');
    await type('reads');

    expect(model().relations[0]).toMatchObject({ text: 'reads', technology: 'SQL' });
    expect(said()).toBe('Text changed');
  });

  it('edits the text of a relation on a double click on it', async () => {
    const canvas = fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
    canvas.textDoubleClicked.emit({
      lineId: 'stores',
      key: 'label',
      event: new MouseEvent('dblclick'),
    });
    await naming();

    expect(field().value).toBe('writes');
    expect(selection().ids()).toEqual(['stores']);
  });

  it('gives a relation a text, removes it, and keeps it with Escape', async () => {
    await select('pays');
    await press('Enter');
    await naming();
    await type('charges');
    expect(model().relations[1]!.text).toBe('charges');

    await press('Enter');
    await naming();
    await type('no', 'Escape');
    expect(model().relations[1]!.text).toBe('charges');
    expect(said()).toBe('Text kept');

    await press('Enter');
    await naming();
    await type('');
    expect(model().relations[1]!.text).toBeUndefined();
    expect(said()).toBe('Text removed');
  });

  it('copies a boundary with what is inside and the relations between, and pastes them', async () => {
    await select('platform');

    const text = await clipboard('copy');
    expect(said()).toBe('Copied 1 boundary and 2 containers');
    await clipboard('paste', text);

    expect(ids()).toHaveLength(8);
    const [platform, web, db] = selection().ids();
    expect(of(web!).parent).toBe(platform);
    expect(of(db!).parent).toBe(platform);
    expect(model().relations).toHaveLength(3);
    expect(model().relations.at(-1)).toMatchObject({ from: web, to: db, text: 'writes' });
    expect(new Set(ids()).size).toBe(8);
  });

  it.each([
    ['bank', 'bank'],
    ['angular', 'web'],
    ['carts', 'db'],
    ['writes', 'stores'],
    ['sql', 'stores'],
  ])('finds "%s", selects it and brings it into view', async (query, id) => {
    const canvas = fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
    const reveal = vi.spyOn(canvas, 'reveal');
    element.querySelector<HTMLElement>('[data-action=find]')!.click();
    await settle();
    const input = element.querySelector<HTMLInputElement>('cx-find input')!;
    input.value = query;
    input.dispatchEvent(new Event('input'));
    await settle();
    await press('Enter', {}, input);

    expect(selection().ids()).toEqual([id]);
    // It comes with the frames after the selection, which a busy machine draws later than `settle`.
    await vi.waitFor(() => expect(reveal).toHaveBeenCalled(), { timeout: 4000 });
  });

  const step = () => TestBed.inject(GridPreference).gap();
  const corners = (...chosen: string[]) => chosen.map((id) => [rect(id).x, rect(id).y]);

  it('moves the selected elements with Alt and an arrow, with what lies in them', async () => {
    const before = model();
    const moved = ['web', 'db', 'customer'];
    const from = corners(...moved);
    await select('platform', 'customer');

    await alt('ArrowRight');

    expect(corners(...moved)).toEqual(from.map(([x, y]) => [x! + step(), y]));
    expect(said()).toBe('2 elements moved right');
    document_.store.undo();
    expect(model()).toBe(before);
  });

  it('moves nothing with Alt and an arrow without a selection or when locked', async () => {
    const before = model();
    await alt('ArrowRight');
    await select('stores');
    await alt('ArrowRight');
    await select('bank');
    const unlock = document_.store.lock();
    await alt('ArrowRight');
    unlock();

    expect(model()).toBe(before);
    expect(said()).toBe('');
  });

  it('lists the shortcuts of C4 diagrams with the shared ones', async () => {
    await press('?');

    const names = [...element.querySelectorAll('cx-shortcuts-dialog td')].map((e) => e.textContent);
    expect(names).toEqual(
      expect.arrayContaining(['Select the nearest element', ...C4_SHORTCUTS.map((s) => s.name)]),
    );
    expect(names.join()).not.toContain('component');
  });
});
