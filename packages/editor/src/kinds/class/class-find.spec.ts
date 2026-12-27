import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { parseClassDiagram, type ClassDiagram } from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { classDiagramEditor } from './class-diagram-editor';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const SAMPLE = `kind: class-diagram
version: 1
name: Orders
packages:
  - id: domain
    name: Ordering
    description: what a customer buys
classes:
  - id: order
    name: Order
    package: domain
    stereotype: aggregate
    notes: [kept for ten years]
    attributes:
      - { visibility: "-", name: total, type: Money }
    methods:
      - { visibility: "+", name: addLine, params: "item: Product", returns: Receipt }
  - id: state
    name: State
    stereotype: enumeration
    values: [shipped]
relations:
  - id: has
    kind: association
    from: order
    to: state
    label: is in
`;

describe('finding an element of a class diagram', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let open: OpenDocument;

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };

  const start = async (model: ClassDiagram) => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(classDiagramEditor),
      ],
    });
    const registry = TestBed.inject(DocumentRegistry);
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    document.body.appendChild(element);
    await settle();
    open = await registry.open(classDiagramEditor, { model, name: 'Orders' });
    await settle();
    const canvas = fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
    await vi.waitFor(() => expect(canvas['rendered']()).toBe(true), { timeout: 20000 });
  };

  afterEach(() => element.remove());

  const press = (target: Element, key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
  };
  const field = () => element.querySelector<HTMLInputElement>('cx-find input');
  const count = () => element.querySelector('cx-find [role=status]')!.textContent!.trim();
  const selected = () => open.injector.get(Selection).ids();
  const type = async (text: string) => {
    field()!.value = text;
    field()!.dispatchEvent(new Event('input'));
    await settle();
  };
  const ctrlF = async (target: Element = document.body) => {
    const event = press(target, 'f', { ctrlKey: true });
    await settle();
    return event;
  };

  it('opens with Mod+F and with the button, with the focus in the field', async () => {
    await start(parseClassDiagram(SAMPLE));
    expect(field()).toBeNull();

    expect((await ctrlF()).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(field());
    expect(count()).toBe('');

    press(field()!, 'Escape');
    await settle();
    expect(field()).toBeNull();

    element.querySelector<HTMLElement>('[data-action=find]')!.click();
    await settle();
    expect(document.activeElement).toBe(field());
  });

  it.each([
    ['ORDERING', 'domain'],
    ['order', 'domain'],
    ['stat', 'state'],
    ['ship', 'state'],
    ['TOTAL', 'order'],
    ['addline', 'order'],
    ['is in', 'has'],
    ['customer buys', 'domain'],
    ['aggregate', 'order'],
    ['ten years', 'order'],
    ['money', 'order'],
    ['product', 'order'],
    ['receipt', 'order'],
  ])('finds %s', async (text, first) => {
    await start(parseClassDiagram(SAMPLE));
    await ctrlF();
    await type(text);

    press(field()!, 'Enter');
    await settle();

    expect(selected()).toEqual([first]);
  });

  it('brings a class found by a note into view like every other hit', async () => {
    await start(parseClassDiagram(SAMPLE));
    const reveal = vi.spyOn(Canvas.prototype, 'revealElement');
    await ctrlF();
    await type('ten years');

    press(field()!, 'Enter');
    await settle();

    expect(selected()).toEqual(['order']);
    expect(reveal).toHaveBeenCalledWith('order', 0.75);
    reveal.mockRestore();
  });

  it('counts the hits and goes through them, around the ends', async () => {
    await start(parseClassDiagram(SAMPLE));
    const reveal = vi.spyOn(Canvas.prototype, 'revealElement');
    await ctrlF();
    await type('order');
    expect(count()).toBe('2 hits');
    expect(selected()).toEqual([]);

    const steps: [boolean, string, string][] = [
      [false, 'domain', '1 of 2 hits'],
      [false, 'order', '2 of 2 hits'],
      [false, 'domain', '1 of 2 hits'],
      [true, 'order', '2 of 2 hits'],
    ];
    for (const [shiftKey, id, text] of steps) {
      press(field()!, 'Enter', { shiftKey });
      await settle();
      expect(selected()).toEqual([id]);
      expect(count()).toBe(text);
    }
    expect(reveal).toHaveBeenCalledWith('order', 0.75);
    expect(document.activeElement).toBe(field());
    reveal.mockRestore();

    await type('nothing');
    expect(count()).toBe('No hits');
    press(field()!, 'Enter');
    await settle();
    expect(selected()).toEqual(['order']);

    press(field()!, 'Escape');
    await settle();
    expect(field()).toBeNull();
    expect(selected()).toEqual(['order']);
  });

  it.each(['Escape', 'the close button'])(
    'keeps the selection when %s closes a search begun on a package',
    async (how) => {
      await start(parseClassDiagram(SAMPLE));
      const group = element.querySelector<HTMLElement>('cx-canvas .f-group')!;
      group.focus();
      await settle();
      expect(selected()).toEqual(['domain']);
      await ctrlF(group);
      await type('total');
      press(field()!, 'Enter');
      await settle();
      expect(selected()).toEqual(['order']);
      const reveal = vi.spyOn(Canvas.prototype, 'revealElement');

      if (how === 'Escape') press(field()!, 'Escape');
      else element.querySelector<HTMLElement>('cx-find [data-find=close]')!.click();
      await settle();

      expect(field()).toBeNull();
      expect(selected()).toEqual(['order']);
      expect(document.activeElement).toBe(element.querySelector('cx-canvas f-flow'));
      expect(reveal).not.toHaveBeenCalled();
      reveal.mockRestore();
    },
  );

  it('leaves the key to the source panel', async () => {
    await start(parseClassDiagram(SAMPLE));
    element
      .querySelector('.editor')!
      .insertAdjacentHTML(
        'beforeend',
        '<cx-source-panel><button type="button">x</button></cx-source-panel>',
      );

    const event = await ctrlF(element.querySelector('cx-source-panel button')!);

    expect(event.defaultPrevented).toBe(false);
    expect(field()).toBeNull();
  });

  it('finds the one class among 500', async () => {
    const classes = Array.from({ length: 500 }, (_, i) => ({
      id: `c${i}`,
      name: `Class${i}`,
      position: { x: (i % 25) * 260, y: Math.floor(i / 25) * 200 },
      attributes: [{ visibility: '+', name: `field${i}`, type: 'string' }],
      methods: [{ visibility: '+', name: `run${i}`, params: '', returns: 'void' }],
    }));
    await start({ ...parseClassDiagram(SAMPLE), packages: [], relations: [], classes } as never);
    await ctrlF();

    await type('class499');

    expect(count()).toBe('1 hit');
  }, 60_000);
});
