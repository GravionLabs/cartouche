// The reader of PlantUML text: its time grows linearly with the text.
// Budgets in milliseconds: docs/specs/performance-budgets.md, which says how to set one.

import { expectWithinBudget, measure } from '@gravionlabs/cartouche-format/testing/perf';
import { describe, expect, it } from 'vitest';
import { largeSequenceDiagram } from '../testing/large';
import { renderSequenceDiagramPlantUml } from './plantuml';
import { readSequenceDiagramPlantUml } from './plantuml-read';

/** How many times the small diagram the large one is. */
const FACTOR = 8;

/** Linear time gives `FACTOR`, quadratic time its square; the rest is room for a busy machine. */
const MOST = 3 * FACTOR;

describe('reading PlantUML', () => {
  const time = (messages: number): number => {
    const text = renderSequenceDiagramPlantUml(largeSequenceDiagram(messages));
    return measure(() => readSequenceDiagramPlantUml(text));
  };

  it('grows linearly with the text and is within its budget', () => {
    const small = time(500);
    const large = time(500 * FACTOR);
    expectWithinBudget(`sequence-diagram, ${500 * FACTOR} messages: read PlantUML`, large, 70);
    expect(large / small).toBeLessThan(MOST);
  });
});
