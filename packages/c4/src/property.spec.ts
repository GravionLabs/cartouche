// @vitest-environment jsdom
// Mermaid needs a document.
import {
  type C4Diagram,
  C4_DIAGRAM_KIND,
  C4_DIAGRAM_VERSION,
  parseC4Diagram,
  renderC4DiagramMermaid,
  serializeC4Diagram,
  serializeC4DiagramJson,
} from '@gravionlabs/cartouche-c4';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FIELDS } from './fields';
import {
  itRefusesBadInput,
  itRoundTrips,
  RUNS,
  text,
} from '@gravionlabs/cartouche-format/testing/arbitraries';
import { diagrams } from './testing-diagrams';
import { read } from './testing-mermaid';

describe('C4 diagram file, property-based', () => {
  itRoundTrips(diagrams, parseC4Diagram, serializeC4Diagram);
  itRefusesBadInput(
    diagrams,
    parseC4Diagram,
    serializeC4Diagram,
    { kind: C4_DIAGRAM_KIND, version: C4_DIAGRAM_VERSION, name: 'A' },
    [...new Set(Object.values(FIELDS).flat())],
  );
});

describe('C4 diagram JSON, property-based', () => {
  itRoundTrips(diagrams, parseC4Diagram, serializeC4DiagramJson);
});

describe('C4 diagram Mermaid, property-based', () => {
  it('gives Mermaid text that it parses, for any diagram', async () => {
    await fc.assert(
      fc.asyncProperty(
        diagrams,
        fc.array(text, { minLength: 4, maxLength: 4 }),
        async (generated, texts) => {
          // Also with names and texts of only white space or empty.
          const renamed: C4Diagram = {
            ...generated,
            elements: generated.elements.map((element, i) => ({
              ...element,
              name: texts[i]!,
              description: texts[(i + 1) % 4]!,
              ...(element.type === 'container' ? { technology: texts[(i + 2) % 4]! } : {}),
            })),
            relations: generated.relations.map((r, i) => ({
              ...r,
              text: texts[i]!,
              technology: texts[(i + 3) % 4]!,
            })),
          };
          for (const model of [generated, renamed]) {
            await expect(read(renderC4DiagramMermaid(model))).resolves.toBeDefined();
          }
        },
      ),
      RUNS,
    );
  }, 600_000);
});
