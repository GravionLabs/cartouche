// A layout for the specs of the edits: an element is drawn at its position, else in a row.

import type { DataFlowLayout } from './edits';

export const boxes: DataFlowLayout = ({ elements }) =>
  new Map(
    elements.map((e, i) => [
      e.id,
      { ...(e.position ?? { x: i * 200, y: 0 }), width: 100, height: 60 },
    ]),
  );
