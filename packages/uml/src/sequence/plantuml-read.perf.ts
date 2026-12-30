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

const SHORT_FORMS = `== Step ==
[-> A ++ : tick
A -> B ++ #gold : call
B -> C ** : new
return made
group loop each
  A -[#red]->x C --++ : lost
  return
end
note over A, B
  two
  lines
end note
ref over A
  elsewhere
end ref
... later ...
|||
`;

describe('reading PlantUML', () => {
  const time = (messages: number): number => {
    // One block of the forms of hand-written texts for every fifty messages of the writer.
    const written = renderSequenceDiagramPlantUml(largeSequenceDiagram(messages));
    const text = written.replace('@enduml', `${SHORT_FORMS.repeat(messages / 50)}@enduml`);
    return measure(() => readSequenceDiagramPlantUml(text));
  };

  it('grows linearly with the text and is within its budget', () => {
    const small = time(500);
    const large = time(500 * FACTOR);
    expectWithinBudget(`sequence-diagram, ${500 * FACTOR} messages: read PlantUML`, large, 70);
    expect(large / small).toBeLessThan(MOST);
  });
});
