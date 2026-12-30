import { Component, CUSTOM_ELEMENTS_SCHEMA, inject, InjectionToken } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { DiagramKind, Rect } from '@gravionlabs/cartouche-format';
import type { Canvas } from '../canvas/canvas';
import type { DocumentStore } from '../documents/document-store';
import { Selection } from '../documents/view-state';
import { ARROWS, shortcut } from '../shortcuts/shortcuts';
import { provideMemoryStorage } from '../testing/memory-storage';
import { clipboardOf } from './diagram-clipboard';
import { addedBeside } from './nested-changes';
import { nestedBoxes, NestedCanvas, type NestedDrawing } from './nested-canvas';
import {
  type Box,
  BOX_NESTING,
  type Boxes,
  BOXES,
  rectsOf,
  removeBoxes,
  renameBox,
  storeOfBoxes,
} from './testing-nested-kind';

const DRAWING: NestedDrawing<Box, { readonly text: string }> = {
  content: ({ name }, holds, { width }) => ({ text: `${name} ${holds} ${width}` }),
  labelOf: ({ name }) => `Box ${name}`,
  headHeight: () => 25,
  inside: 'things',
};

const CLIPBOARD = clipboardOf<Boxes>({
  kind: {
    serialize: (model) => JSON.stringify(model),
    parse: (text) => ({ model: JSON.parse(text) as Boxes, notes: [] }),
    layout: (model) => ({ bounds: { x: 0, y: 0, width: 0, height: 0 }, elements: rectsOf(model) }),
  } as Partial<DiagramKind<Boxes>> as DiagramKind<Boxes>,
  copy: (model, ids) => {
    const elements = model.elements.filter(({ id }) => ids.includes(id));
    return elements.length > 0 ? { ...model, elements, relations: [] } : undefined;
  },
  add: (model, copy, middle = { x: 700, y: 700 }) => {
    const added = copy.elements.map(({ id, type, name }) => ({
      id: `${id}-copy`,
      type,
      name,
      position: middle,
    }));
    return {
      diagram: { ...model, elements: [...model.elements, ...added] },
      ids: added.map(({ id }) => id),
      idOf: new Map(added.map(({ id }, i) => [copy.elements[i]!.id, id])),
    };
  },
  idsOf: ({ elements }) => elements.map(({ id }) => id),
  counted: ({ elements }) => [[elements.length, 'box', 'boxes']],
});

const addNew = (diagram: Boxes, parent?: string) => ({
  diagram: {
    ...diagram,
    elements: [...diagram.elements, { id: 'new', type: 'box', name: 'New', parent } as Box],
  },
  id: 'new',
});

/** What the object asks of the canvas inside, which draws nothing here. */
class FakeCanvas {
  busy = false;
  fitted = 0;
  readonly revealed: Rect[] = [];
  connecting = () => this.busy;
  viewMiddle = () => ({ x: 900, y: 900 });
  reveal = (rect: Rect) => {
    this.revealed.push(rect);
  };
  revealWhenDrawn = (rect: Rect) => {
    this.revealed.push(rect);
  };
  afterSorted = (then: () => void) => then();
  fitWhenDrawn = () => {
    this.fitted++;
  };
}

const STORE = new InjectionToken<DocumentStore<Boxes>>('store');

@Component({
  selector: 'cx-box-canvas',
  template: '<f-flow tabindex="0"></f-flow>',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  host: { '(document:keydown)': 'nested.onKey($event)' },
})
class BoxCanvas {
  readonly store = inject(STORE);
  readonly inner = new FakeCanvas();
  readonly nested = new NestedCanvas<Boxes, Box, { readonly text: string }>({
    store: this.store,
    selection: inject(Selection),
    canvas: () => this.inner as unknown as Canvas,
    kind: BOX_NESTING,
    drawing: DRAWING,
    rects: () => rectsOf(this.store.model()),
    clipboard: CLIPBOARD,
    shortcuts: {
      addBeside: shortcut('add-beside', 'Edit', 'Add', ['N']),
      moveSelection: shortcut(
        'move-selection',
        'Edit',
        'Move',
        ARROWS.map((arrow) => `Alt+${arrow}`),
      ),
      duplicate: shortcut('duplicate', 'Edit', 'Duplicate', ['Mod+D']),
    },
    rename: renameBox,
    remove: removeBoxes,
    addBeside: (diagram, beside) => addedBeside(BOX_NESTING, diagram, beside, addNew),
  });
}

describe('nestedBoxes', () => {
  const boxes = (drawing = DRAWING) => nestedBoxes(BOXES.elements, rectsOf(BOXES), drawing);

  it('makes nodes of the elements that hold nothing, each in its group', () => {
    const { nodes } = boxes();
    expect(nodes.map(({ id, parentId }) => [id, parentId])).toEqual([
      ['leaf', 'inner'],
      ['free', undefined],
      ['pin', undefined],
    ]);
    expect(nodes[0]).toMatchObject({
      text: 'Leaf false 100',
      label: 'Box Leaf',
      position: { x: 40, y: 80 },
      width: 100,
      height: 40,
    });
  });

  it('makes groups of those that hold others, the outer ones first', () => {
    const { groups } = boxes();
    expect(groups.map(({ id, parentId }) => [id, parentId])).toEqual([
      ['outer', undefined],
      ['inner', 'outer'],
    ]);
    expect(groups[1]).toMatchObject({
      text: 'Inner true 140',
      label: 'Box Inner, with things inside',
      position: { x: 20, y: 40 },
      size: { width: 140, height: 100 },
      headHeight: 25,
      holds: true,
    });
  });

  it('leaves it to the kind what is a group, also an empty one', () => {
    const { nodes, groups } = boxes({ ...DRAWING, isGroup: ({ type }) => type === 'box' });
    expect(nodes.map(({ id }) => id)).toEqual(['leaf', 'pin']);
    expect(groups.map(({ id, label, holds }) => [id, label, holds])).toEqual([
      ['outer', 'Box Outer, with things inside', true],
      ['free', 'Box Free', false],
      ['inner', 'Box Inner, with things inside', true],
    ]);
  });

  it('draws nothing of an empty diagram', () => {
    expect(nestedBoxes([], new Map(), DRAWING)).toEqual({ nodes: [], groups: [] });
  });
});

describe('NestedCanvas', () => {
  let fixture: ComponentFixture<BoxCanvas>;
  let opened: Boxes;
  let store: DocumentStore<Boxes>;
  let selection: Selection;
  let nested: BoxCanvas['nested'];
  let inner: FakeCanvas;

  const open = (model: Boxes = BOXES) => {
    opened = model;
    store = TestBed.inject(STORE);
    fixture = TestBed.createComponent(BoxCanvas);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    ({ nested, inner } = fixture.componentInstance);
    selection = TestBed.inject(Selection);
  };
  const element = (id: string) => store.model().elements.find((e) => e.id === id);
  const press = (key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', {
      key,
      code: key,
      bubbles: true,
      cancelable: true,
      ...init,
    });
    document.body.dispatchEvent(event);
    return event;
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        Selection,
        provideMemoryStorage(),
        { provide: STORE, useFactory: () => storeOfBoxes(opened) },
      ],
    });
  });
  afterEach(() => fixture?.nativeElement.remove());

  it('names the element that would take what is dragged, and none while locked', () => {
    open();
    nested.onDraggedOver({ ids: ['pin'], at: { x: 450, y: 20 } });
    expect(nested.target()).toBe('free');
    nested.onDraggedOver(undefined);
    expect(nested.target()).toBeUndefined();

    store.lock();
    nested.onDraggedOver({ ids: ['pin'], at: { x: 450, y: 20 } });
    expect(nested.target()).toBeUndefined();
  });

  it('puts what is dropped into the element under the pointer, in one undo step', () => {
    open();
    nested.onMoved([{ id: 'pin', position: { x: 410, y: 10 }, at: { x: 450, y: 20 } }]);
    expect(element('pin')).toMatchObject({ parent: 'free', position: { x: 410, y: 10 } });
    expect(nested.announcement()).toBe('Pin moved into Free');
    store.undo();
    expect(store.model()).toBe(BOXES);
  });

  it('drops nothing while the document is locked, and says nothing', () => {
    open();
    store.lock();
    nested.onMoved([{ id: 'pin', position: { x: 410, y: 10 }, at: { x: 450, y: 20 } }]);
    expect(store.model()).toBe(BOXES);
    expect(nested.announcement()).toBe('');
  });

  it('moves the selection by a step of the grid with Alt and an arrow', () => {
    open();
    selection.set(['outer']);
    expect(press('ArrowRight', { altKey: true }).defaultPrevented).toBe(true);
    expect(element('leaf')!.position).toEqual({ x: 60, y: 80 });
    expect(nested.announcement()).toBe('Outer moved right');
    expect(inner.revealed).toEqual([{ x: 20, y: 0, width: 180, height: 160 }]);
  });

  it('leaves the arrows to a line that is drawn', () => {
    open();
    selection.set(['free']);
    inner.busy = true;
    press('ArrowRight', { altKey: true });
    expect(store.model()).toBe(BOXES);
  });

  it('adds an element beside the selected one with N and names it in the same undo step', () => {
    open();
    selection.set(['leaf']);
    press('n');
    expect(element('new')!.parent).toBe('inner');
    expect(selection.ids()).toEqual(['new']);
    expect(nested.renaming.renaming()).toBe('new');

    nested.renaming.commit('new', 'Bolt');
    expect(element('new')!.name).toBe('Bolt');
    store.undo();
    expect(store.model()).toBe(BOXES);
  });

  it('renames the selected element with F2, and keeps the name for an empty one', () => {
    open();
    selection.set(['free']);
    press('F2');
    expect(nested.renaming.renaming()).toBe('free');
    nested.renaming.commit('free', 'Chest');
    expect(element('free')!.name).toBe('Chest');
    expect(nested.announcement()).toBe('Named Chest');

    nested.menu.rename('free');
    nested.renaming.commit('free', ' ');
    expect(element('free')!.name).toBe('Chest');
  });

  it('renames elements only, no relation', () => {
    open();
    expect(nested.menu.canRename('free')).toBe(true);
    expect(nested.menu.canRename('rope')).toBe(false);
  });

  it('duplicates the selection with Mod+D and selects the copy', () => {
    open();
    selection.set(['free']);
    press('d', { ctrlKey: true });
    expect(selection.ids()).toEqual(['free-copy']);
    expect(element('free-copy')!.name).toBe('Free');
    expect(nested.announcement()).toBe('Duplicated 1 box');
    expect(inner.revealed).toEqual([{ x: 700, y: 700, width: 100, height: 40 }]);
  });

  it('cuts the selection and pastes it in the middle of the view', async () => {
    open();
    selection.set(['free']);
    let text = '';
    await nested.clipboard.cutWith((copied) => {
      text = copied;
      return Promise.resolve();
    });
    expect(element('free')).toBeUndefined();
    expect(store.model().relations).toEqual([]);
    expect(selection.ids()).toEqual([]);

    nested.clipboard.pasteFrom(text);
    expect(element('free-copy')!.position).toEqual({ x: 900, y: 900 });
    expect(selection.ids()).toEqual(['free-copy']);
  });

  it('removes elements and relations, and selects nothing', () => {
    open();
    selection.set(['rope', 'leaf']);
    nested.remove(['rope', 'leaf']);
    expect(element('leaf')).toBeUndefined();
    expect(store.model().relations).toEqual([]);
    expect(selection.ids()).toEqual([]);
  });

  it('adds the first element of an empty diagram, selected and with the focus in the canvas', () => {
    open({ name: 'Empty', elements: [], relations: [] });
    expect(nested.empty()).toBe(true);
    nested.addFirst((diagram) => addNew(diagram));
    expect(nested.empty()).toBe(false);
    expect(selection.ids()).toEqual(['new']);
    expect(inner.fitted).toBe(1);
    expect(document.activeElement?.localName).toBe('f-flow');
  });

  it('adds no first element while locked', () => {
    open({ name: 'Empty', elements: [], relations: [] });
    store.lock();
    nested.addFirst((diagram) => addNew(diagram));
    expect(nested.empty()).toBe(true);
    expect(selection.ids()).toEqual([]);
  });

  it('draws the model as it changes', () => {
    open();
    expect(nested.groups().map(({ id }) => id)).toEqual(['outer', 'inner']);
    nested.remove(['leaf']);
    expect(nested.groups().map(({ id }) => id)).toEqual(['outer']);
    expect(nested.nodes().map(({ id }) => id)).toEqual(['inner', 'free', 'pin']);
  });
});
