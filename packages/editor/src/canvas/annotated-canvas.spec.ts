import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { Annotation, AnnotationLayout, Rect } from '@gravionlabs/cartouche-format';
import { DocumentStore } from '../documents/document-store';
import { DocumentFindings } from '../documents/findings';
import { Selection, SHOWN_ELEMENTS } from '../documents/view-state';
import { provideMemoryStorage } from '../testing/memory-storage';
import { Canvas } from './canvas';
import { CanvasControls } from './canvas-controls';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const ANNOTATIONS: readonly Annotation[] = [
  { id: 'why', type: 'note', text: 'Because', to: 'a' },
  { id: 'phase', type: 'frame', name: 'Phase 1', around: ['a', 'b'] },
];
const LAYOUT: AnnotationLayout = {
  frames: new Map([
    [
      'phase',
      {
        box: { x: -10, y: -28, width: 320, height: 88 },
        name: { x: 0, y: -23, width: 56, height: 18 },
      },
    ],
  ]),
  notes: new Map([['why', { x: 0, y: 100, width: 76, height: 30 }]]),
  lines: new Map([
    [
      'why',
      [
        { x: 38, y: 100 },
        { x: 38, y: 50 },
      ],
    ],
  ]),
};
const ELEMENTS = new Map<string, Rect>([
  ['a', { x: 0, y: 0, width: 100, height: 50 }],
  ['b', { x: 200, y: 0, width: 100, height: 50 }],
  ['why', LAYOUT.notes.get('why')!],
  ['phase', LAYOUT.frames.get('phase')!.box],
]);
const shown = signal<ReadonlyMap<string, Rect>>(ELEMENTS);

@Component({
  imports: [Canvas],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    CanvasControls,
    Selection,
    { provide: SHOWN_ELEMENTS, useValue: () => shown() },
    {
      provide: DocumentFindings,
      useValue: {
        marks: signal(
          new Map([
            ['why', { severity: 'error', summary: '1 error' }],
            ['phase', { severity: 'warning', summary: '1 warning' }],
          ]),
        ),
      },
    },
    {
      provide: DocumentStore,
      useValue: {
        model: signal({}),
        kind: {
          layout: () => ({ elements: ELEMENTS }),
          annotations: { list: () => ANNOTATIONS, targets: () => ['a', 'b'] },
        },
      },
    },
  ],
  template: `<cx-canvas [nodes]="nodes" [annotations]="annotations()" />`,
})
class TestHost {
  readonly nodes = [
    { id: 'a', label: 'Box A', position: { x: 0, y: 0 } },
    { id: 'b', label: 'Box B', position: { x: 200, y: 0 } },
  ];
  readonly annotations = signal<AnnotationLayout | undefined>(LAYOUT);
  readonly canvas = viewChild.required(Canvas);
}

describe('Canvas with notes and frames', () => {
  let fixture: ComponentFixture<TestHost>;
  let element: HTMLElement;

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await fixture.whenStable();
  };
  const find = (selector: string) => element.querySelector<HTMLElement>(selector)!;
  const selection = () => fixture.debugElement.children[0]!.injector.get(Selection);
  const press = async (key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    find('f-flow').dispatchEvent(event);
    await settle();
  };

  beforeEach(async () => {
    shown.set(ELEMENTS);
    TestBed.configureTestingModule({ providers: [provideMemoryStorage()] });
    fixture = TestBed.createComponent(TestHost);
    element = fixture.nativeElement;
    document.body.append(element);
    await settle();
    await vi.waitUntil(() => fixture.componentInstance.canvas().shown(), { timeout: 4000 });
  });

  afterEach(() => element.remove());

  it('draws the note, its line and the frame behind the nodes', () => {
    const note = find('.cx-note');
    expect(note.textContent.trim()).toBe('Because');
    expect(note.style.transform.replaceAll(' ', '')).toContain('0px,100px');
    const line = note.querySelector('line')!;
    expect(['x1', 'y1', 'x2', 'y2'].map((name) => line.getAttribute(name))).toEqual([
      '38',
      '0',
      '38',
      '-50',
    ]);
    const frame = find('.cx-frame');
    expect(find('.cx-frame-name').textContent).toBe('Phase 1');
    expect(find('.f-groups-container').contains(frame)).toBe(true);
    expect(find('.f-nodes-container').lastElementChild).toBe(note);
  });

  it('names both with what they are of and what was found about them', () => {
    expect(find('.cx-note').getAttribute('aria-label')).toBe('Note on Box A: Because, 1 error');
    expect(find('.cx-frame').getAttribute('aria-label')).toBe(
      'Frame Phase 1, around Box A; Box B, 1 warning',
    );
    expect(find('.cx-note').dataset['severity']).toBe('error');
    expect(find('.cx-frame').dataset['severity']).toBe('warning');
  });

  it.each([
    ['.cx-note-text', 'why'],
    ['.cx-frame-edge.left', 'phase'],
    ['.cx-frame-name', 'phase'],
  ])('selects by a click on %s', async (part, id) => {
    const target = find(part);
    target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
    target.dispatchEvent(
      new MouseEvent('mousedown', { bubbles: true, buttons: 1, clientX: 5, clientY: 5 }),
    );
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 }));
    await settle();

    expect(selection().ids()).toEqual([id]);
  });

  it('goes to the frame and back with the arrows, and tells a screen reader', async () => {
    selection().set(['a']);
    await settle();

    await press('ArrowUp');
    expect(selection().ids()).toEqual(['phase']);
    expect(find('f-flow').getAttribute('aria-activedescendant')).toBe(find('.cx-frame').id);
    expect(find('.cx-frame').classList.contains('f-selected')).toBe(true);

    await press('ArrowDown');
    expect(selection().ids()).toEqual(['a']);
  });

  it('moves a node that was picked up instead of going to the frame', async () => {
    selection().set(['a']);
    await settle();

    await press(' ');
    await press('ArrowUp');
    expect(selection().ids()).toEqual(['a']);

    await press('Escape');
    await press('ArrowUp');
    expect(selection().ids()).toEqual(['phase']);
  });

  it.each([
    ['.cx-note', 'why'],
    ['.cx-frame', 'phase'],
  ])('asks for the field of %s with Enter', async (part, id) => {
    const controls = fixture.debugElement.children[0]!.injector.get(CanvasControls);
    const enter = () => new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });

    selection().set([id]);
    await settle();
    await press('Enter');
    expect(controls.fieldWanted()).toBe(id);

    controls.fieldTaken();
    selection().clear();
    find(part).dispatchEvent(enter());
    await settle();
    expect(controls.fieldWanted()).toBe(id);
    expect(selection().ids()).toEqual([id]);
  });

  it('asks for no field with Enter on an element, on several or with a modifier', async () => {
    const controls = fixture.debugElement.children[0]!.injector.get(CanvasControls);
    for (const ids of [['a'], ['why', 'phase'], []]) {
      selection().set(ids);
      await settle();
      await press('Enter');
    }
    selection().set(['why']);
    await settle();
    await press('Enter', { ctrlKey: true });

    expect(controls.fieldWanted()).toBeNull();
  });

  it.each([
    ['.cx-note-text', 'why'],
    ['.cx-frame-name', 'phase'],
  ])('asks for the field with a double click on %s', async (part, id) => {
    const controls = fixture.debugElement.children[0]!.injector.get(CanvasControls);
    find(part).dispatchEvent(new MouseEvent('dblclick', { bubbles: true, ctrlKey: true }));
    expect(controls.fieldWanted()).toBeNull();

    find(part).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await settle();

    expect(controls.fieldWanted()).toBe(id);
    expect(selection().ids()).toEqual([id]);
  });

  it('hides the note of an element that the view leaves out', async () => {
    shown.set(new Map([...ELEMENTS].filter(([id]) => id !== 'a')));
    await settle();

    expect(find('.cx-note')).toBeNull();
    expect(find('.cx-frame').getAttribute('aria-label')).toContain('around Box B');
  });

  it('draws only the nodes of a layout without annotations', async () => {
    fixture.componentInstance.annotations.set(undefined);
    await settle();

    expect(element.querySelectorAll('.cx-note, .cx-frame')).toHaveLength(0);
    expect(element.querySelectorAll('.f-node')).toHaveLength(2);
  });
});
