import { drawnSize } from './canvas-view';

describe('drawnSize', () => {
  const draw = (...boxes: readonly (readonly [string, DOMRect])[]) => {
    const element = document.createElement('div');
    for (const [name, rect] of boxes) {
      const box = document.createElement('div');
      box.className = name;
      box.getBoundingClientRect = () => rect;
      element.append(box);
    }
    return element;
  };
  const rect = (left: number, top: number, width: number, height: number) =>
    ({ left, top, right: left + width, bottom: top + height }) as DOMRect;

  it('spans nodes and groups, and nothing else, at 100 %', () => {
    const element = draw(
      ['f-node', rect(-20, 10, 40, 20)],
      ['f-group', rect(50, 30, 100, 60)],
      ['other', rect(-900, -900, 2000, 2000)],
    );

    expect(drawnSize(element, 0.5)).toEqual({ width: 340, height: 160 });
  });

  it('is the size of a single node', () => {
    expect(drawnSize(draw(['f-node', rect(5, 5, 80, 40)]), 1)).toEqual({ width: 80, height: 40 });
  });
});
