// The reader of PlantUML text: its time grows linearly with the text.
// Budgets in milliseconds: docs/specs/performance-budgets.md, which says how to set one.

import { expectWithinBudget, measure } from '@gravionlabs/cartouche-format/testing/perf';
import { describe, expect, it } from 'vitest';
import { largeClassDiagram } from '../testing/large';
import { renderClassDiagramPlantUml } from './plantuml';
import { readClassDiagramPlantUml } from './plantuml-read';

/** How many times the small diagram the large one is. */
const FACTOR = 8;

/** Linear time gives `FACTOR`, quadratic time its square; the rest is room for a busy machine. */
const MOST = 3 * FACTOR;

describe('reading PlantUML', () => {
  const time = (classes: number): number => {
    const text = renderClassDiagramPlantUml(largeClassDiagram(classes));
    return measure(() => readClassDiagramPlantUml(text));
  };

  it('grows linearly with the text and is within its budget', () => {
    const small = time(200);
    const large = time(200 * FACTOR);
    expectWithinBudget(`class-diagram, ${200 * FACTOR} classes: read PlantUML`, large, 120);
    expect(large / small).toBeLessThan(MOST);
  });
});
