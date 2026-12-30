// @vitest-environment jsdom
// Notes and frames in the Mermaid and PlantUML text of every kind of UML diagram.

import * as uml from '@gravionlabs/cartouche-uml';
import mermaid from 'mermaid';
import { describe, expect, it } from 'vitest';

/** What could end a note, a line or a comment too early. */
const AWKWARD = 'say "hi"\nend note %% {x}: a; b direction tb %%{init}%% \\';

const annotations = (element: string, other: string, line: string) =>
  `annotations:
  - { id: n1, type: note, text: ${JSON.stringify(AWKWARD)}, to: ${element} }
  - { id: n2, type: note, text: Second, to: ${element} }
  - { id: n3, type: note, text: About the line, to: ${line} }
  - { id: f1, type: frame, name: ${JSON.stringify(AWKWARD)}, around: [${element}, ${other}] }
`;

const CLASS = `kind: class-diagram
version: 1
name: Shop
packages:
  - { id: p, name: Sales }
classes:
  - { id: a, name: Order, package: p }
  - { id: b, name: Line }
relations:
  - { id: l, kind: association, from: a, to: b }
`;

const STATE = `kind: state-diagram
version: 1
name: Order
states:
  - { id: start, type: initial }
  - { id: outer, name: Open, description: Waiting }
  - { id: a, name: Unpaid, parent: outer }
  - { id: h, type: history, parent: outer }
  - { id: c, type: choice }
transitions:
  - { id: l, from: start, to: outer }
`;

const relations = (kind: string, name: string, extra: string) => `kind: ${name}
version: 1
name: Shop
elements:
  - { id: a, name: A${extra} }
  - { id: b, name: B${extra} }
relations:
  - { id: l, kind: ${kind}, from: a, to: b }
`;

interface Case {
  readonly head: string;
  readonly notes: string;
  readonly render: (source: string) => readonly [string, string];
}

function renderers<T>(
  parse: (source: string) => T,
  toMermaid: (diagram: T) => string,
  toPlantUml: (diagram: T) => string,
): Case['render'] {
  return (source) => {
    const diagram = parse(source);
    return [toMermaid(diagram), toPlantUml(diagram)];
  };
}

const elements = annotations('a', 'b', 'l');
const CASES: Readonly<Record<string, Case>> = {
  class: {
    head: CLASS,
    notes: elements,
    render: renderers(
      uml.parseClassDiagram,
      uml.renderClassDiagramMermaid,
      uml.renderClassDiagramPlantUml,
    ),
  },
  state: {
    head: STATE,
    notes: annotations('a', 'outer', 'l'),
    render: renderers(
      uml.parseStateDiagram,
      uml.renderStateDiagramMermaid,
      uml.renderStateDiagramPlantUml,
    ),
  },
  sequence: {
    head: `kind: sequence-diagram
version: 1
name: Shop
participants:
  - { id: a, name: A, kind: actor }
  - { id: b, name: B, kind: control }
messages:
  - { id: l, from: a, to: b, kind: sync }
`,
    notes: elements,
    render: renderers(
      uml.parseSequenceDiagram,
      uml.renderSequenceDiagramMermaid,
      uml.renderSequenceDiagramPlantUml,
    ),
  },
  activity: {
    head: `kind: activity-diagram
version: 1
name: Shop
nodes:
  - { id: a, type: action, name: A }
  - { id: b, type: action, name: B }
flows:
  - { id: l, from: a, to: b }
`,
    notes: elements,
    render: renderers(
      uml.parseActivityDiagram,
      uml.renderActivityDiagramMermaid,
      uml.renderActivityDiagramPlantUml,
    ),
  },
  component: {
    head: relations('depends-on', 'component-diagram', ''),
    notes: elements,
    render: renderers(
      uml.parseComponentDiagram,
      uml.renderComponentDiagramMermaid,
      uml.renderComponentDiagramPlantUml,
    ),
  },
  'use case': {
    head: relations('include', 'use-case-diagram', ', type: use-case'),
    notes: elements,
    render: renderers(
      uml.parseUseCaseDiagram,
      uml.renderUseCaseDiagramMermaid,
      uml.renderUseCaseDiagramPlantUml,
    ),
  },
  deployment: {
    head: relations('communication-path', 'deployment-diagram', ', type: node'),
    notes: elements,
    render: renderers(
      uml.parseDeploymentDiagram,
      uml.renderDeploymentDiagramMermaid,
      uml.renderDeploymentDiagramPlantUml,
    ),
  },
};

/** The lines that the annotations add; every line of the text without them stays. */
function added(without: string, withThem: string): string[] {
  const rest = without.split('\n');
  const own = withThem.split('\n').filter((line) => {
    if (line !== rest[0]) return true;
    rest.shift();
    return false;
  });
  expect(rest).toEqual([]);
  return own.map((line) => line.trim());
}

/** The lines of both texts; the sentence on what is drawn counts no notes and frames. */
function linesOf({ head, notes, render }: Case) {
  const before = render(head);
  const after = render(head + notes);
  return [added(before[0], after[0]), added(before[1], after[1])] as const;
}

describe('notes and frames in Mermaid and PlantUML text', () => {
  it.each(Object.entries(CASES))('Mermaid accepts them in a %s diagram', async (_, one) => {
    const [text] = one.render(one.head + one.notes);
    await expect(mermaid.parse(text)).resolves.toBeTruthy();
  });

  it.each(Object.entries(CASES).filter(([kind]) => kind !== 'class' && kind !== 'state'))(
    'are comments in a %s diagram',
    (_, one) => {
      const [mermaidLines, plantUmlLines] = linesOf(one);
      expect(mermaidLines).toHaveLength(4);
      expect(mermaidLines.filter((line) => !line.startsWith('%% '))).toEqual([]);
      expect(plantUmlLines).toHaveLength(4);
      expect(plantUmlLines.filter((line) => !line.startsWith("' "))).toEqual([]);
      expect(plantUmlLines[2]).toBe("' note on line from A to B: About the line");
    },
  );

  it('are notes to a class, and comments for the rest', () => {
    const source =
      CLASS +
      `annotations:
  - { id: n1, type: note, text: Important, to: a }
  - { id: n2, type: note, text: Alone }
  - { id: n3, type: note, text: On a package, to: p }
  - { id: n4, type: note, text: On a line, to: l }
  - { id: n5, type: note, text: Lost, to: gone }
  - { id: f1, type: frame, name: Core, around: [a, b] }
`;
    const [mermaidLines, plantUmlLines] = linesOf({
      ...CASES['class']!,
      head: CLASS,
      notes: source.slice(CLASS.length),
    });
    expect(mermaidLines).toEqual([
      'note for c0 "Important"',
      '%% note: Alone',
      '%% note on Sales: On a package',
      '%% note on line from Order to Line: On a line',
      '%% note on gone #40;unknown#41;: Lost',
      '%% frame Core around Order, Line',
    ]);
    expect(plantUmlLines).toEqual([
      'note bottom of c0 : Important',
      "' note: Alone",
      "' note on Sales: On a package",
      "' note on line from Order to Line: On a line",
      "' note on gone (unknown): Lost",
      "' frame Core around Order, Line",
    ]);
  });

  it('are notes to a state, in the block of the state for Mermaid', () => {
    const notes = `annotations:
  - { id: n1, type: note, text: Inner, to: a }
  - { id: n2, type: note, text: Outer, to: outer }
  - { id: n3, type: note, text: Start, to: start }
  - { id: n4, type: note, text: Again, to: h }
  - { id: n5, type: note, text: Which, to: c }
`;
    const [mermaidLines, plantUmlLines] = linesOf({ ...CASES['state']!, notes });
    const [text] = CASES['state']!.render(STATE + notes);
    expect(text).toContain('\n    note right of s2 : Inner\n');
    expect(mermaidLines).toEqual(
      expect.arrayContaining([
        'note right of s2 : Inner',
        'note right of s1 : Outer',
        'note right of s3 : Again',
        'note right of s4 : Which',
        '%% note on initial state start: Start',
      ]),
    );
    expect(mermaidLines).toHaveLength(5);
    expect(plantUmlLines).toEqual([
      'note right of s2 : Inner',
      'note right of s1 : Outer',
      'note right of s0 : Start',
      'note right of s4 : Which',
      "' note on history h: Again",
    ]);
  });

  it('keeps a note to a state a note when Mermaid reads it, not a text of the state', () => {
    const [text] = CASES['state']!.render(
      STATE.replace('transitions:\n  - { id: l, from: start, to: outer }\n', '') +
        'annotations:\n  - { id: n, type: note, text: Extra, to: outer }\n',
    );
    const read = JSON.stringify(uml.readStateDiagramMermaid(text, { name: 'x' }));
    expect(read).toContain('Notes are left out.');
    expect(read).not.toContain('Extra');
  });
});
