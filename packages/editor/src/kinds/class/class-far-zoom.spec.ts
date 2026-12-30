import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { parseClassDiagram } from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import { DocumentRegistry } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { MemoryStorage, provideMemoryStorage } from '../../testing/memory-storage';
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
classes:
  - id: order
    name: Order
    stereotype: entity
    attributes:
      - { visibility: "-", name: total, type: Money }
    methods:
      - { visibility: "+", name: add }
    notes: [Aggregate root]
  - id: clock
    name: Clock
`;

describe('class diagram zoomed far out', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  const canvas = () => fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
  const flow = () => element.querySelector('f-flow')!;
  const nodes = () => [...element.querySelectorAll<HTMLElement>('.f-node')];
  const names = () => nodes().map((node) => node.getAttribute('aria-label'));
  const card = () => nodes()[0]!.querySelector<HTMLElement>('.class-card')!;
  const style = (selector: string) => getComputedStyle(card().querySelector(selector)!);

  /** On a busy machine f-flow takes longer than `settle`; before that it takes no input. */
  const rendered = () =>
    vi.waitFor(() => expect(canvas()['rendered']()).toBe(true), { timeout: 4000 });

  const zoom = async (scale: number) => {
    canvas().setScale(scale);
    await settle();
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideMemoryStorage(new MemoryStorage()),
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(classDiagramEditor),
      ],
    });
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    await settle();
    await TestBed.inject(DocumentRegistry).open(classDiagramEditor, {
      model: parseClassDiagram(SAMPLE),
      name: 'Orders',
    });
    await settle();
    await rendered();
    await settle();
  });

  it('leaves the contents of the cards out below 4 px of text, and keeps their names', async () => {
    await zoom(1);
    const before = names();
    expect(flow().classList).not.toContain('cx-far');
    expect(style('.attributes').display).not.toBe('none');

    await zoom(0.2);

    expect(flow().classList).toContain('cx-far');
    for (const part of ['.attributes', '.methods', '.notes']) {
      expect(style(part).display).toBe('none');
    }
    expect(style('.head').visibility).toBe('hidden');
    expect(names()).toEqual(before);

    await zoom(0.5);

    expect(flow().classList).not.toContain('cx-far');
    expect(style('.attributes').display).not.toBe('none');
    expect(style('.head').visibility).not.toBe('hidden');
  });

  it('gives a card the height of the layout and of the lines between its parts', async () => {
    // Head, attributes, methods and notes, one row each, with a stereotype: 5 rows of 18 px,
    // 4 paddings of 16 px and 3 lines; the other card is a head with a name.
    const heights = nodes().map((node) =>
      node.querySelector<HTMLElement>('.class-card')!.style.getPropertyValue('--cx-card-height'),
    );

    expect(heights).toEqual(['157px', '34px']);
  });

  it('keeps a card with an open field whole', async () => {
    await zoom(0.2);
    const name = card().querySelector<HTMLElement>('.name')!;

    name.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await settle();

    expect(card().querySelector('input.rename')).not.toBeNull();
    expect(style('.head').visibility).not.toBe('hidden');
    expect(style('.attributes').display).not.toBe('none');
  });
});
