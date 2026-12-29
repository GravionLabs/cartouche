import { TestBed } from '@angular/core/testing';
import type { DocumentStore } from '../documents/document-store';
import { Selection } from '../documents/view-state';
import { NestedInspector, shownFor, titlesOf } from './nested-inspector';
import {
  type Box,
  BOX_NESTING,
  type Boxes,
  BOXES,
  changeBox,
  changeRope,
  fitsRope,
  removeBoxes,
  renameBox,
  type Rope,
  storeOfBoxes,
} from './testing-nested-kind';

describe('shownFor', () => {
  it('shows the diagram without a selection, also for an id that is gone', () => {
    expect(shownFor(BOXES, [])).toEqual({ type: 'diagram', name: 'Attic' });
    expect(shownFor(BOXES, ['gone'])).toEqual({ type: 'diagram', name: 'Attic' });
  });

  it('shows the one selected element or relation', () => {
    expect(shownFor(BOXES, ['free', 'gone'])).toMatchObject({
      type: 'element',
      element: { name: 'Free' },
    });
    expect(shownFor(BOXES, ['rope'])).toMatchObject({
      type: 'relation',
      relation: { from: 'free', to: 'pin' },
    });
  });

  it('counts several, elements and relations', () => {
    expect(shownFor(BOXES, ['free', 'rope', 'gone'])).toEqual({ type: 'several', count: 2 });
  });
});

describe('titlesOf', () => {
  it('adds the id only where two have the same name', () => {
    const elements = [
      { id: 'a', name: 'Box' },
      { id: 'b', name: 'Box' },
      { id: 'c', name: 'Lid' },
    ];
    expect([...titlesOf(elements, ({ name }) => name).values()]).toEqual([
      'Box (a)',
      'Box (b)',
      'Lid',
    ]);
  });
});

describe('NestedInspector', () => {
  let store: DocumentStore<Boxes>;
  let selection: Selection;
  let nested: NestedInspector<Boxes, Box, Rope>;

  const open = (model: Boxes = BOXES) => {
    store = storeOfBoxes(model);
    selection = new Selection();
    nested = TestBed.runInInjectionContext(
      () =>
        new NestedInspector<Boxes, Box, Rope>({
          store,
          selection,
          kind: BOX_NESTING,
          relations: ({ relations }) => relations,
          relationKinds: ['tie', 'knot'],
          relationTexts: { tie: 'Tie', knot: 'Knot' },
          fitsEnd: (kind, _end, element) => fitsRope(kind, element),
          changeElement: changeBox,
          changeRelation: changeRope,
          rename: renameBox,
          remove: removeBoxes,
        }),
    );
  };
  const element = (id: string) => store.model().elements.find((e) => e.id === id)!;
  const rope = () => store.model().relations[0]!;
  const field = (value: string) => Object.assign(document.createElement('input'), { value });

  beforeEach(() => open());

  it('gives another element fields of its own', () => {
    expect(nested.key()).toEqual(['diagram']);
    selection.set(['free']);
    expect(nested.key()).toEqual(['free']);
    selection.set(['rope']);
    expect(nested.key()).toEqual(['rope']);
    selection.set(['free', 'pin']);
    expect(nested.key()).toEqual(['several']);
  });

  it('calls an end that is no element by its id', () => {
    expect(nested.nameOf('free')).toBe('Free');
    expect(nested.nameOf('gone')).toBe('gone');
  });

  it('lists a relation with the element at its other end and its label', () => {
    expect(nested.entryOf(rope(), 'to')).toEqual({ id: 'rope', text: 'Pin' });
    nested.setLabel(rope(), ' tight ');
    expect(nested.entryOf(rope(), 'from')).toEqual({ id: 'rope', text: 'Free: tight' });
  });

  it('offers the stereotypes in use, each once and sorted', () => {
    nested.setElement('free', { stereotype: 'old' });
    nested.setElement('inner', { stereotype: 'new' });
    nested.setElement('outer', { stereotype: 'old' });
    expect(nested.stereotypes()).toEqual(['new', 'old']);
  });

  it('offers as parents what can hold the element, and puts it there', () => {
    selection.set(['pin']);
    expect(nested.parents().map(({ id }) => id)).toEqual(['inner', 'outer', 'free']);
    nested.move('free');
    expect(element('pin').parent).toBe('free');
    expect(nested.announcement()).toBe('Pin moved into Free');
    nested.move('');
    expect(element('pin').parent).toBeUndefined();
  });

  it('shows a parent that does not fit, but not to be chosen', () => {
    open({
      ...BOXES,
      elements: BOXES.elements.map((e) => (e.id === 'free' ? { ...e, parent: 'pin' } : e)),
    });
    selection.set(['free']);
    expect(nested.parents().at(-1)).toEqual({ id: 'pin', label: 'Pin', refused: true });
  });

  it('moves nothing while the document is locked, and says nothing', () => {
    selection.set(['pin']);
    store.lock();
    nested.move('free');
    expect(store.model()).toBe(BOXES);
    expect(nested.announcement()).toBe('');
  });

  it('offers the ends and kinds that the relation accepts', () => {
    expect(nested.endElements()).toEqual({ from: [], to: [] });
    expect(nested.kinds()).toEqual([]);

    selection.set(['rope']);
    expect(nested.kinds()).toEqual([{ id: 'tie', text: 'Tie' }]);
    nested.setEnd('rope', 'to', 'outer');
    expect(nested.kinds().map(({ id }) => id)).toEqual(['tie', 'knot']);
    nested.setKind('rope', 'knot');
    expect(nested.relationKind(rope())).toBe('Knot');
    expect(nested.endElements().from.map(({ id }) => id)).toEqual(['inner', 'outer', 'free']);
  });

  it('shows an end that does not fit, but not to be chosen', () => {
    open({ ...BOXES, relations: [{ id: 'rope', kind: 'knot', from: 'free', to: 'pin' }] });
    selection.set(['rope']);
    expect(nested.endElements().to.at(-1)).toEqual({ id: 'pin', text: 'Pin', refused: true });
  });

  it('brings back a name that was emptied', () => {
    const input = field(' ');
    nested.setName('free', input);
    expect(input.value).toBe('Free');
    expect(store.model()).toBe(BOXES);
    input.value = ' Chest ';
    nested.setName('free', input);
    expect(element('free').name).toBe('Chest');
    expect(input.value).toBe('Chest');
  });

  it('changes nothing for a field nobody typed in, also where it dropped line breaks', () => {
    open({
      ...BOXES,
      elements: [{ id: 'a', type: 'box', name: 'Two\nlines', stereotype: 'so\nlong' }],
      relations: [],
    });
    const before = store.model();
    nested.setName('a', field('Twolines'));
    nested.setText(element('a'), 'stereotype', 'solong');
    nested.setText(element('a'), 'description', '');
    expect(store.model()).toBe(before);
  });

  it('colors the selected elements in one undo step, and tells where they differ', () => {
    nested.setElement('free', { color: 'blue' });
    const before = store.model();
    selection.set(['free', 'pin', 'rope']);
    expect(nested.severalColor()).toEqual({ value: undefined, mixed: true });
    nested.setColors('green');
    expect(nested.severalColor()).toEqual({ value: 'green', mixed: false });
    store.undo();
    expect(store.model()).toBe(before);
  });

  it('removes what is selected, and selects nothing', () => {
    selection.set(['free']);
    nested.remove();
    expect(store.model().elements.map(({ id }) => id)).toEqual(['leaf', 'inner', 'outer', 'pin']);
    expect(selection.ids()).toEqual([]);
  });

  it('selects a listed relation, and nothing when closed', () => {
    nested.select('rope');
    expect(selection.ids()).toEqual(['rope']);
    nested.close();
    expect(selection.ids()).toEqual([]);
  });
});
