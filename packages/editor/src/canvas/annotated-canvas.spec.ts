import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FDraggableDirective, FMoveNodesEvent, FNodeDirective } from '@foblex/flow';
import {
  type Annotated,
  type Annotation,
  type AnnotationLayout,
  annotationSupport,
  type Rect,
} from '@gravionlabs/cartouche-format';
import { DocumentStore } from '../documents/document-store';
import { DocumentFindings } from '../documents/findings';
import { Selection, SHOWN_ELEMENTS } from '../documents/view-state';
import { provideMemoryStorage } from '../testing/memory-storage';
import { Canvas } from './canvas';
import { CanvasControls } from './canvas-controls';
import type { CanvasDrag, CanvasMove } from './canvas-model';
import { GridPreference } from './grid-preference';
import { ViewMode } from './view-mode';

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
const model = signal<Annotated>({ annotations: ANNOTATIONS });
const support = { ...annotationSupport<Annotated>(() => ['a', 'b']), linkedNotesOnly: false };
const change = (edit: (before: Annotated) => Annotated) => model.update(edit);
const shown = signal<ReadonlyMap<string, Rect>>(ELEMENTS);
const locked = signal(false);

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
        model,
        apply: change,
        amend: change,
        locked,
        kind: { layout: () => ({ elements: ELEMENTS }), annotations: support },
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
    model.set({ annotations: ANNOTATIONS });
    support.linkedNotesOnly = false;
    locked.set(false);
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

  const controls = () => fixture.debugElement.children[0]!.injector.get(CanvasControls);
  const field = () => element.querySelector<HTMLTextAreaElement>('.cx-note textarea');
  const doubleClick = async (part: string, init: MouseEventInit = {}) => {
    find(part).dispatchEvent(new MouseEvent('dblclick', { bubbles: true, ...init }));
    await settle();
  };

  it('asks for the name of a frame with Enter', async () => {
    selection().set(['phase']);
    await settle();
    await press('Enter');
    expect(controls().fieldWanted()).toBe('phase');

    controls().fieldTaken();
    selection().clear();
    find('.cx-frame').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();
    expect(controls().fieldWanted()).toBe('phase');
    expect(selection().ids()).toEqual(['phase']);
  });

  it('asks for the name of a frame with a double click', async () => {
    await doubleClick('.cx-frame-name', { ctrlKey: true });
    expect(controls().fieldWanted()).toBeNull();

    await doubleClick('.cx-frame-name');
    expect(controls().fieldWanted()).toBe('phase');
    expect(selection().ids()).toEqual(['phase']);
    expect(field()).toBeNull();
  });

  it('opens no field with Enter or F2 on an element, on several or with a modifier', async () => {
    for (const ids of [['a'], ['why', 'phase'], []]) {
      selection().set(ids);
      await settle();
      await press('Enter');
      await press('F2');
    }
    selection().set(['why']);
    await settle();
    await press('Enter', { ctrlKey: true });
    await press('F2', { shiftKey: true });

    expect(controls().fieldWanted()).toBeNull();
    expect(field()).toBeNull();
  });

  describe('the field of a note', () => {
    const open = async () => {
      selection().set(['why']);
      await settle();
      await press('Enter');
    };
    const type = async (key: string, init: KeyboardEventInit = {}) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
      field()!.dispatchEvent(event);
      await settle();
      return event;
    };
    const textOfNote = () => (model().annotations![0] as { text: string }).text;

    it.each(['Enter', 'F2'])('opens with %s, with its text selected', async (key) => {
      selection().set(['why']);
      await settle();
      await press(key);

      expect(field()!.value).toBe('Because');
      expect([field()!.selectionStart, field()!.selectionEnd]).toEqual([0, 7]);
      expect(field()!.getAttribute('aria-label')).toBe('Note text');
      expect(document.activeElement).toBe(field());
      expect(controls().fieldWanted()).toBeNull();
    });

    it('opens with F2 also while nothing has the focus', async () => {
      selection().set(['why']);
      await settle();
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
      await settle();

      expect(field()).not.toBeNull();
    });

    it('opens with a double click, but not with a modifier', async () => {
      await doubleClick('.cx-note-text', { shiftKey: true });
      expect(field()).toBeNull();

      await doubleClick('.cx-note-text');
      expect(field()!.value).toBe('Because');
      expect(selection().ids()).toEqual(['why']);
    });

    it.each([{ ctrlKey: true }, { metaKey: true }])(
      'keeps the text with Enter and %o and gives the focus back',
      async (modifier) => {
        const applied = vi.spyOn(model, 'update');
        await open();
        field()!.value = 'First\nSecond';
        await type('Enter', modifier);

        expect(textOfNote()).toBe('First\nSecond');
        expect(applied).toHaveBeenCalledTimes(1);
        expect(field()).toBeNull();
        expect(document.activeElement).toBe(find('f-flow'));
        applied.mockRestore();
      },
    );

    it('keeps the text when it is left, and gives the focus back to the diagram', async () => {
      await open();
      field()!.value = 'Left';
      field()!.blur();
      await settle();

      expect(textOfNote()).toBe('Left');
      expect(field()).toBeNull();
      expect(document.activeElement).toBe(find('f-flow'));
    });

    it('leaves Enter to the text', async () => {
      await open();
      const event = await type('Enter');

      expect(event.defaultPrevented).toBe(false);
      expect(field()).not.toBeNull();
    });

    it('gives the text up with Escape', async () => {
      await open();
      field()!.value = 'Other';
      await type('Escape');

      expect(textOfNote()).toBe('Because');
      expect(field()).toBeNull();
      expect(document.activeElement).toBe(find('f-flow'));
    });

    it.each(['', '  \n ', 'Because'])('makes no step for %j', async (value) => {
      const applied = vi.spyOn(model, 'update');
      await open();
      field()!.value = value;
      await type('Enter', { ctrlKey: true });

      expect(applied).not.toHaveBeenCalled();
      expect(textOfNote()).toBe('Because');
      applied.mockRestore();
    });

    it('takes the text for a save while it stays open', async () => {
      await open();
      field()!.value = 'Saved';
      field()!.dispatchEvent(new Event('cxpreview'));
      await settle();

      expect(textOfNote()).toBe('Saved');
      expect(field()!.value).toBe('Saved');
    });

    it('keeps its keys and the pointer from the canvas', async () => {
      await open();
      for (const key of ['ArrowUp', 'Delete', 't', 'F2']) await type(key);
      field()!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));

      expect(selection().ids()).toEqual(['why']);
      expect(model()).toStrictEqual({ annotations: ANNOTATIONS });
      expect(find('.cx-note').classList).toContain('f-node-dragging-disabled');
    });

    it.each([
      ['view mode', () => TestBed.inject(ViewMode).toggle()],
      ['a locked document', () => locked.set(true)],
    ])('does not open in %s', async (_, forbid) => {
      forbid();
      await open();
      await press('F2');
      await doubleClick('.cx-note-text');

      expect(field()).toBeNull();
      expect(controls().fieldWanted()).toBeNull();
    });

    it('goes with its note, and does not come back with it', async () => {
      await open();
      model.set({ annotations: [ANNOTATIONS[1]!] });
      await settle();
      model.set({ annotations: ANNOTATIONS });
      await settle();

      expect(field()).toBeNull();
    });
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

  describe('when they are dragged', () => {
    const pointer = (type: string, at: number, init: PointerEventInit = {}) =>
      new PointerEvent(type, { bubbles: true, clientX: at, clientY: at, ...init });
    /** Presses and moves the pointer, without letting go. */
    const press = (part: string) => {
      find(part).dispatchEvent(pointer('pointerdown', 100));
      document.dispatchEvent(pointer('pointermove', 150));
    };
    /** Lets go, after which f-flow reports where it has put things. */
    const drop = async (moves: readonly CanvasMove[], init: PointerEventInit = {}) => {
      document.dispatchEvent(pointer('pointerup', 150, init));
      fixture.debugElement
        .query(By.directive(FDraggableDirective))
        .injector.get(FDraggableDirective)
        .fMoveNodes.emit(new FMoveNodesEvent([...moves]));
      await settle();
    };
    const reported = () => {
      const moved = vi.fn<(moves: readonly CanvasMove[]) => void>();
      fixture.componentInstance.canvas().moved.subscribe(moved);
      return moved;
    };
    const noted = () => model().annotations![0];

    beforeEach(() => {
      TestBed.inject(GridPreference).setSize('normal');
      TestBed.inject(GridPreference).setSnap(true);
    });

    it.each([
      ['on the grid', {}, { x: 10, y: 110 }],
      ['as it is with Alt', { altKey: true }, { x: 13, y: 118 }],
    ])('keeps the place of a note, %s', async (_, init, position) => {
      const moved = reported();
      press('.cx-note');
      await drop([{ id: 'why', position: { x: 13, y: 118 } }], init);

      expect(noted()).toStrictEqual({ ...ANNOTATIONS[0], position });
      expect(moved).not.toHaveBeenCalled();
    });

    it('gives the drag of a note up with Escape', async () => {
      press('.cx-note');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await drop([{ id: 'why', position: { x: 13, y: 118 } }]);

      expect(model()).toStrictEqual({ annotations: ANNOTATIONS });
      expect(find('.cx-note').style.transform.replaceAll(' ', '')).toContain('0px,100px');
    });

    it('reports the elements of a frame, the first on the grid, and drops them into nothing', async () => {
      const moved = reported();
      const over = vi.fn<(drag: CanvasDrag | undefined) => void>();
      fixture.componentInstance.canvas().draggedOver.subscribe(over);
      const parentOfA = () =>
        fixture.debugElement
          .query(By.css('.f-node[data-cx-id=a]'))
          .injector.get(FNodeDirective)
          .fParentId();

      press('.cx-frame-edge.top');
      expect(parentOfA()).toBe('phase');
      await drop([{ id: 'phase', position: { x: 13, y: -16 } }]);

      // The frame went by 23 and 12.
      expect(moved.mock.calls).toEqual([
        [
          [
            { id: 'a', position: { x: 30, y: 10 } },
            { id: 'b', position: { x: 230, y: 10 } },
          ],
        ],
      ]);
      expect(parentOfA()).toBeFalsy();
      expect(over.mock.calls).toEqual([[undefined]]);
      expect(model()).toStrictEqual({ annotations: ANNOTATIONS });
    });

    it('moves a note with the element it is selected with', async () => {
      const moved = reported();
      selection().set(['a', 'why']);
      await settle();
      press('.f-node[data-cx-id=a]');
      await drop([
        { id: 'a', position: { x: 20, y: 0 } },
        { id: 'why', position: { x: 20, y: 100 } },
      ]);

      expect(moved.mock.calls[0]![0]).toMatchObject([{ id: 'a', position: { x: 30, y: 10 } }]);
      expect(moved.mock.calls[0]![0][0]!.at).toBeDefined();
      expect(noted()).toMatchObject({ position: { x: 30, y: 110 } });
    });

    it('gives no place to a note that is put down where it was', async () => {
      await drop([{ id: 'why', position: { x: 0, y: 100 } }]);
      expect(model()).toStrictEqual({ annotations: ANNOTATIONS });
    });
  });

  it('keeps both in place in a kind that places notes itself', async () => {
    support.linkedNotesOnly = true;
    fixture.componentInstance.annotations.set({ ...LAYOUT });
    await settle();

    expect(find('.cx-note').classList).toContain('f-node-dragging-disabled');
    expect(find('.cx-frame').classList).toContain('f-group-dragging-disabled');
    selection().set(['why', 'phase']);
    expect(fixture.componentInstance.canvas().moveAnnotated('ArrowUp')).toBe(false);
  });
});
