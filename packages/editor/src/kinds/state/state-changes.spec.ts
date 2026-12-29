import { layoutStateDiagram, parseStateDiagram, STATE_PADDING } from '@gravionlabs/cartouche-uml';
import { searchableStateElements } from './state-search';
import {
  addHistory,
  addNewState,
  addStateAfter,
  alignStates,
  arrangeable,
  distributeStates,
  dropElements,
  dropTarget,
  historyRefusal,
  isArranged,
  moveElements,
  parentChangeText,
  possibleParents,
  putInto,
  setDirection,
  setSpacing,
  addNextState,
  nextStateOffer,
} from './state-changes';

const diagram = parseStateDiagram(`kind: state-diagram
version: 1
name: Nested
states:
  - id: outer
    name: Outer
  - id: inner
    name: Inner
    parent: outer
  - id: a
    name: A
    parent: inner
  - id: b
    name: State
`);

describe('changes of a state diagram', () => {
  it('moves the states however deep inside a moved state', () => {
    const at = layoutStateDiagram(diagram).elements;
    const { x, y } = at.get('outer')!;

    const next = moveElements(diagram, [{ id: 'outer', position: { x: x + 10, y: y + 5 } }]);

    expect(next.states.find((s) => s.id === 'a')!.position).toEqual({
      x: at.get('a')!.x + 10,
      y: at.get('a')!.y + 5,
    });
    expect(next.states.filter((s) => s.position).map((s) => s.id)).toEqual(['a', 'b']);
    expect(isArranged(next)).toBe(true);
  });

  it('gives a new state a name no state has', () => {
    const { diagram: next, id } = addNewState(diagram);
    expect(next.states.find((s) => s.id === id)!.name).toBe('State2');
  });

  it('aligns and distributes states of the same parent only', () => {
    expect(arrangeable(diagram, ['outer', 'b'])).toEqual(['outer', 'b']);
    // What lies in a selected state moves with it.
    expect(arrangeable(diagram, ['outer', 'inner', 'a'])).toEqual(['outer']);
    expect(arrangeable(diagram, ['a', 'b'])).toEqual([]);
    expect(alignStates(diagram, ['a', 'b'], 'left')).toBe(diagram);
    expect(distributeStates(diagram, ['outer', 'b'], 'across')).toBe(diagram);
  });

  it('aligns a state with others inside, which move with it', () => {
    const next = alignStates(diagram, ['outer', 'b'], 'left');

    const at = layoutStateDiagram(next).elements;
    expect(at.get('outer')!.x).toBe(at.get('b')!.x);
    const before = layoutStateDiagram(diagram).elements;
    expect(at.get('a')!.x - at.get('outer')!.x).toBe(before.get('a')!.x - before.get('outer')!.x);
  });

  it('adds the next state in the same parent, over nothing', () => {
    const { diagram: next, id } = addStateAfter(diagram, 'a');

    const added = next.states.find((s) => s.id === id)!;
    expect(added).toMatchObject({ name: 'State2', parent: 'inner' });
    const at = layoutStateDiagram(next).elements;
    const [outer, other] = [at.get('outer')!, at.get('b')!];
    expect(
      outer.x + outer.width <= other.x ||
        outer.x >= other.x + other.width ||
        outer.y + outer.height <= other.y ||
        outer.y >= other.y + other.height,
    ).toBe(true);
    // No state had a position, and none has one now.
    expect(next.states.filter((s) => s.position)).toEqual([]);
  });

  it('takes a choice that holds already as no change', () => {
    expect(setDirection(diagram, 'top-bottom')).toBe(diagram);
    expect(setSpacing(diagram, 'normal')).toBe(diagram);
  });
});

const boxes = parseStateDiagram(`kind: state-diagram
version: 1
name: Boxes
states:
  - id: box
    name: Box
  - id: in
    name: In
    parent: box
    position: { x: 40, y: 120 }
  - id: one
    name: One
    position: { x: 500, y: 100 }
  - id: two
    name: Two
    position: { x: 800, y: 100 }
  - id: start
    type: initial
    position: { x: 500, y: 400 }
  - id: end
    type: final
    position: { x: 800, y: 400 }
transitions:
  - id: go
    from: one
    to: two
  - id: stay
    from: in
    to: one
`);

describe('a state put into another', () => {
  const of = (diagram: typeof boxes, id: string) => diagram.states.find((s) => s.id === id)!;
  const rect = (diagram: typeof boxes, id: string) => layoutStateDiagram(diagram).elements.get(id)!;
  const middle = (id: string) => {
    const { x, y, width, height } = rect(boxes, id);
    return { x: x + width / 2, y: y + height / 2 };
  };
  /** A drag of `id` by the pointer to the point, with the state under it. */
  const drag = (diagram: typeof boxes, id: string, at: { x: number; y: number }) =>
    dropElements(diagram, [{ id, position: { x: at.x - 10, y: at.y - 10 }, at }]);

  it('takes the innermost state under the pointer, but not itself, a start or an end', () => {
    expect(dropTarget(boxes, ['one'], middle('in'))).toBe('in');
    expect(dropTarget(boxes, ['one'], middle('start'))).toBeUndefined();
    expect(dropTarget(boxes, ['one'], middle('end'))).toBeUndefined();
    expect(dropTarget(boxes, ['one'], middle('one'))).toBeUndefined();
    expect(dropTarget(boxes, ['box'], middle('in'))).toBeUndefined();
    expect(possibleParents(boxes, ['box']).map((s) => s.id)).toEqual(['one', 'two']);
    expect(putInto(boxes, ['box'], 'in')).toBe(boxes);
    expect(putInto(boxes, ['one'], 'start')).toBe(boxes);
    expect(putInto(boxes, ['one'], 'one')).toBe(boxes);
  });

  it('lies in what it is dropped on, which grows around it, and keeps every transition', () => {
    const next = drag(boxes, 'one', middle('two'));

    expect(of(next, 'one').parent).toBe('two');
    expect(of(next, 'two').position).toBeUndefined();
    expect(of(next, 'in').position).toEqual({ x: 40, y: 120 });
    expect(of(next, 'start').position).toEqual({ x: 500, y: 400 });
    expect(next.transitions).toEqual(boxes.transitions);
    const outer = rect(next, 'two');
    const inner = rect(next, 'one');
    expect(outer.x).toBeLessThan(inner.x);
    expect(outer.y + outer.height).toBeGreaterThan(inner.y + inner.height);
  });

  it('leaves its parent when dropped outside, which stays where it was', () => {
    const before = rect(boxes, 'box');

    const next = drag(boxes, 'in', { x: 300, y: 700 });

    expect(of(next, 'in').parent).toBeUndefined();
    expect(of(next, 'box').position).toEqual({ x: before.x, y: before.y });
    expect(of(next, 'one').position).toEqual({ x: 500, y: 100 });
    expect(next.transitions).toEqual(boxes.transitions);
  });

  it('stays in its parent when dropped inside it', () => {
    const { x, y } = rect(boxes, 'box');

    const next = drag(boxes, 'in', { x: x + 5, y: y + 5 });

    expect(of(next, 'in').parent).toBe('box');
  });

  it('only moves without a pointer', () => {
    const next = dropElements(boxes, [{ id: 'one', position: { x: 800, y: 100 } }]);

    expect(of(next, 'one').parent).toBeUndefined();
  });

  it('takes several states along, with what lies in them', () => {
    const next = putInto(boxes, ['box', 'in', 'one'], 'two');

    expect(of(next, 'box').parent).toBe('two');
    expect(of(next, 'one').parent).toBe('two');
    expect(of(next, 'in').parent).toBe('box');
    expect(of(next, 'start').position).toEqual({ x: 500, y: 400 });
    const holder = rect(next, 'two');
    for (const id of ['box', 'one']) {
      const child = rect(next, id);
      expect(child.x).toBeGreaterThan(holder.x);
      expect(child.x + child.width).toBeLessThan(holder.x + holder.width);
    }
    expect(rect(next, 'one').x).toBeGreaterThanOrEqual(
      rect(next, 'box').x + rect(next, 'box').width,
    );
  });

  it('is set down beside the state it is taken out of', () => {
    const next = putInto(boxes, ['in'], undefined);
    const box = rect(next, 'box');
    const out = rect(next, 'in');

    expect(of(next, 'in').parent).toBeUndefined();
    expect(out.x >= box.x + box.width || out.y >= box.y + box.height).toBe(true);
  });

  it('says what happens', () => {
    expect(parentChangeText(boxes, ['one', 'two'], 'box')).toBe('One and Two moved into Box');
    expect(parentChangeText(boxes, ['in'], undefined)).toBe('In moved out of Box');
    expect(parentChangeText(boxes, ['in'], 'box')).toBeUndefined();
  });
});

describe('a history', () => {
  const two = parseStateDiagram(`kind: state-diagram
version: 1
name: Histories
states:
  - id: a
    name: A
    position: { x: 100, y: 80 }
  - id: b
    name: B
    position: { x: 500, y: 80 }
`);

  it('stands where the first state goes in a state that had a place and nothing inside', () => {
    const { diagram: next, id } = addHistory(two, 'a');
    const rects = layoutStateDiagram(next).elements;
    expect(rects.get(id!)).toMatchObject({ x: rects.get('a')!.x + STATE_PADDING });
    expect(next.states.find((s) => s.id === id)!.position!.y).toBeGreaterThan(80);
  });

  it('goes only into a state without one, and is never taken out of all', () => {
    const one = addHistory(two, 'a').diagram;
    const both = addHistory(one, 'b').diagram;

    expect(possibleParents(one, ['history']).map((s) => s.id)).toEqual(['a', 'b']);
    expect(possibleParents(both, ['history']).map((s) => s.id)).toEqual(['a']);
    expect(possibleParents(both, ['history', 'history-2'])).toEqual([]);
    expect(putInto(one, ['history'], undefined)).toBe(one);
    expect(parentChangeText(one, ['history'], undefined)).toBeUndefined();
    expect(historyRefusal(one, ['a'])).toBe('the state has a history already');
  });

  it('is found by what it is called', () => {
    const found = searchableStateElements(addHistory(two, 'a').diagram);
    expect(found).toContainEqual({ id: 'history', texts: ['History'] });
  });
});

describe('the state added where a transition was let go', () => {
  const nested = parseStateDiagram(`kind: state-diagram
version: 1
name: Next
states:
  - { id: check, name: State, position: { x: 0, y: 0 } }
  - { id: active, name: Active }
  - { id: idle, name: Idle, parent: active, position: { x: 300, y: 80 } }
  - { id: done, type: final, position: { x: 48, y: 300 } }
`);
  const places = (of: typeof nested) =>
    nested.states.map(({ id }) => {
      const { x, y } = layoutStateDiagram(of).elements.get(id)!;
      return [id, x, y];
    });

  it('has its middle there, a name of its own, and moves no other state', () => {
    const { diagram: next, id } = addNextState(nested, {
      sourceId: 'check',
      type: 'state',
      at: { x: 700, y: 500 },
    });
    const { x, y, width, height } = layoutStateDiagram(next).elements.get(id!)!;

    expect([Math.round(x + width / 2), Math.round(y + height / 2)]).toEqual([700, 500]);
    expect(next.states.at(-1)).toMatchObject({ id, name: 'State2' });
    expect(next.transitions).toMatchObject([{ from: 'check', to: id }]);
    expect(places(next)).toEqual(places(nested));
  });

  it('lies on the grid with a gap, and covers no state', () => {
    const covered = layoutStateDiagram(nested).elements.get('check')!;
    const { diagram: next, id } = addNextState(nested, {
      sourceId: 'check',
      type: 'choice',
      at: { x: covered.x + 4, y: covered.y + 4 },
      gap: 20,
    });
    const { elements } = layoutStateDiagram(next);
    const added = elements.get(id!)!;

    expect([Math.abs(added.x % 20), Math.abs(added.y % 20)]).toEqual([10, 10]);
    expect(
      nested.states.filter((s) => {
        const other = elements.get(s.id)!;
        return (
          added.x < other.x + other.width &&
          other.x < added.x + added.width &&
          added.y < other.y + other.height &&
          other.y < added.y + added.height
        );
      }),
    ).toEqual([]);
  });

  it.each([
    ['done', { menu: false, reason: 'nothing leads out of an end' }],
    ['gone', { menu: false }],
    ['active', { menu: true }],
  ])('offers for a transition from %s', (sourceId, offer) => {
    expect(nextStateOffer(nested, { sourceId, at: { x: 700, y: 500 } })).toEqual(offer);
  });

  it.each(['done', 'gone'])('adds nothing for a transition from %s', (sourceId) => {
    const next = addNextState(nested, { sourceId, type: 'state', at: { x: 700, y: 500 } });

    expect(next).toEqual({ diagram: nested });
  });

  it('adds nothing on a state with others inside', () => {
    const { x, y } = layoutStateDiagram(nested).elements.get('active')!;
    const at = { x: x + 1, y: y + 1 };

    expect(nextStateOffer(nested, { sourceId: 'check', at })).toEqual({ menu: false });
    expect(addNextState(nested, { sourceId: 'check', type: 'state', at }).diagram).toBe(nested);
  });
});

describe('the next state', () => {
  const chain = (extra = '') =>
    parseStateDiagram(`kind: state-diagram
version: 1
name: Chain
${extra}states:
  - { id: a, name: A }
  - { id: done, type: final }
`);

  it('stores no position while no state has one, and draws the transition', () => {
    const { diagram: next, id } = addStateAfter(chain(), 'a');

    expect(next.states.filter((s) => s.position)).toEqual([]);
    expect(next.transitions).toMatchObject([{ from: 'a', to: id }]);
  });

  it('lies ahead in the direction of the diagram, and the others stay', () => {
    const placed = parseStateDiagram(`kind: state-diagram
version: 1
name: Chain
direction: left-right
states:
  - { id: a, name: A, position: { x: 0, y: 0 } }
`);
    const a = layoutStateDiagram(placed).elements.get('a')!;

    const { diagram: next, id } = addStateAfter(placed, 'a');

    const at = layoutStateDiagram(next).elements;
    expect(at.get(id!)!.y).toBe(a.y);
    expect(at.get(id!)!.x).toBeGreaterThan(a.x + a.width);
    expect(at.get('a')).toEqual(a);
  });

  it('adds the asked type without a transition from an end, and nothing for no state', () => {
    const diagram = chain();
    const { diagram: next, id } = addStateAfter(diagram, 'done', 'choice');

    expect(next.states.find((s) => s.id === id)!.type).toBe('choice');
    expect(next.transitions).toEqual([]);
    expect(addStateAfter(diagram, 'gone')).toEqual({ diagram });
  });
});
