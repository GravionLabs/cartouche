import { bendHandles, bendsWith, draggedBends } from './bend-drag';

const LINE = { id: 'a-b', sourceId: 'a', targetId: 'b' };
/** Down, right and down again. */
const PATH = [
  { x: 0, y: 0 },
  { x: 0, y: 100 },
  { x: 200, y: 100 },
  { x: 200, y: 300 },
];
const places = (line: Parameters<typeof bendHandles>[0], scale = 1) =>
  bendHandles(line, scale).map(({ key, at }) => [key, at.x, at.y]);

describe('the handles of a line', () => {
  it('are one in the middle of a line without bends', () => {
    expect(places({ ...LINE, path: PATH, bends: [] })).toEqual([['middle-0', 150, 100]]);
  });

  it('are on each bend and in the middle of each piece, in the order of the line', () => {
    const bends = [
      { x: 0, y: 100 },
      { x: 200, y: 200 },
    ];

    expect(places({ ...LINE, path: PATH, bends })).toEqual([
      ['middle-0', 0, 50],
      ['bend-0', 0, 100],
      ['middle-1', 150, 100],
      ['bend-1', 200, 200],
      ['middle-2', 200, 250],
    ]);
  });

  it('cut a line at the bends in their order where it passes a place twice', () => {
    const path = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 40 },
      { x: 100, y: 0 },
      { x: 300, y: 0 },
    ];
    const bends = [
      { x: 100, y: 40 },
      { x: 100, y: 0 },
    ];

    expect(places({ ...LINE, path, bends }).at(-1)).toEqual(['middle-2', 200, 0]);
  });

  it('keep off the text of the line, farther the more it is zoomed out', () => {
    const line = {
      ...LINE,
      path: [
        { x: 0, y: 0 },
        { x: 0, y: 400 },
      ],
      bends: [],
      texts: [
        { key: 'label', text: 'has', position: { x: 0, y: 200 }, size: { width: 30, height: 18 } },
      ],
    };

    // The next place clear of the 10 units of half the text and half of the 24 px at each zoom.
    expect(places(line, 1)).toEqual([['middle-0', 0, 140]]);
    expect(places(line, 0.2)).toEqual([['middle-0', 0, 100]]);
  });
});

describe('the bends after a drag', () => {
  const bends = [
    { x: 10, y: 10 },
    { x: 50, y: 50 },
  ];
  const bend = { key: 'bend-1', index: 1, adds: false, at: { x: 50, y: 50 } };
  const middle = { key: 'middle-1', index: 1, adds: true, at: { x: 30, y: 10 } };
  const from = { x: 500, y: 500 };

  it('have the bend moved by the way of the pointer at this zoom', () => {
    expect(draggedBends(bends, bend, from, { x: 540, y: 480 }, 2)).toEqual([
      { x: 10, y: 10 },
      { x: 70, y: 40 },
    ]);
    expect(draggedBends(bends, bend, from, { x: 540, y: 480 }, 0.5)).toEqual([
      { x: 10, y: 10 },
      { x: 130, y: 10 },
    ]);
  });

  it('have a new one between its neighbors when a middle was dragged', () => {
    expect(draggedBends(bends, middle, from, { x: 505, y: 530 }, 1)).toEqual([
      { x: 10, y: 10 },
      { x: 35, y: 40 },
      { x: 50, y: 50 },
    ]);
  });

  it('are the same list when the handle is back where it was', () => {
    expect(draggedBends(bends, middle, from, from, 1)).toBe(bends);
    expect(draggedBends(bends, bend, from, from, 1, 20)).toBe(bends);
  });

  it('are on a dot of the grid with snapping', () => {
    expect(draggedBends(bends, bend, from, { x: 517, y: 500 }, 1, 20)[1]).toEqual({ x: 70, y: 50 });
    expect(bendsWith([], { ...middle, index: 0 }, { x: 33, y: 4 }, 20)).toEqual([{ x: 30, y: 10 }]);
  });
});
