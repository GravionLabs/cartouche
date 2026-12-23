// @vitest-environment jsdom
// Mermaid sanitizes labels with DOMPurify, which needs a document.
import {
  type State,
  type StateDiagram,
  type Transition,
  parseStateDiagram,
  renderStateDiagramMermaid,
  stateDiagramKind,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import mermaid from 'mermaid';
import { describe, expect, it } from 'vitest';
import { RUNS, text as anyText } from '../testing-arbitraries';
import { diagrams } from './arbitraries';

const SPECIAL =
  'a "b" \'c\' <d> & #e; #quot; `f` \\g ~h~ *i* $j$ %% {k} (l) [m]: n; o | p / q __init__ _x_';

interface Stated {
  id: string;
  descriptions: string[];
  doc?: unknown[];
  note?: { text: string };
}

/** What Mermaid reads from the text; it throws when its parser refuses it. */
async function read(source: string) {
  await mermaid.parse(source);
  const { db } = (await mermaid.mermaidAPI.getDiagramFromText(source)) as unknown as {
    db: {
      getAccTitle(): string;
      getAccDescription(): string;
      getStates(): Map<string, Stated>;
      getRelations(): { id1: string; id2: string; relationTitle?: string }[];
      getData(): {
        nodes: { id: string; label?: string; parentId?: string; description?: string[] }[];
        edges: { start: string; end: string; label?: string }[];
      };
    };
  };
  // Mermaid keeps entity codes in a form of its own until it draws.
  const shown = (value: string) =>
    value.replace(/ﬂ°°(\d+)¶ß/g, (_, code: string) => String.fromCharCode(Number(code)));
  const { nodes, edges } = db.getData();
  return {
    title: shown(db.getAccTitle()),
    description: shown(db.getAccDescription()),
    nodes: nodes.map((n) => ({
      id: n.id,
      label: shown(n.label ?? ''),
      parent: n.parentId,
      texts: (n.description ?? []).map(shown),
    })),
    edges: edges.map((e) => ({ from: e.start, to: e.end, label: shown(e.label ?? '') })),
  };
}

function diagram(states: State[], transitions: Transition[] = []): StateDiagram {
  return { ...stateDiagramKind.create('A'), states, transitions };
}
const state = (id: string, more: Partial<State> = {}): State => ({
  id,
  type: 'state',
  name: id,
  ...more,
});
const to = (id: string, from: string, target: string, more: Partial<Transition> = {}) => ({
  id,
  from,
  to: target,
  ...more,
});

const sample = parseStateDiagram(`kind: state-diagram
version: 1
name: Order
direction: left-right
states:
  - id: start
    type: initial
  - id: open
    name: Open
    entry: reserve stock
    exit: release stock
  - id: inner
    type: initial
    parent: open
  - id: unpaid
    name: Unpaid
    parent: open
    do: wait for payment
  - id: paid
    name: Paid
    parent: open
    description: All is paid.
  - id: end
    type: final
transitions:
  - id: create
    from: start
    to: open
  - id: first
    from: inner
    to: unpaid
  - id: pay
    from: unpaid
    to: paid
    trigger: payment received
    guard: amount is complete
    action: send receipt
  - id: cancel
    from: open
    to: end
    trigger: cancel
  - id: abort
    from: unpaid
    to: end
    trigger: abort
`);

describe('renderStateDiagramMermaid', () => {
  it('writes states, states inside others, start, end, direction and labels', async () => {
    const written = renderStateDiagramMermaid(sample);
    expect(written).toBe(`stateDiagram-v2
  accTitle: Order
  accDescr: 3 states and 5 transitions. In Open#58; the initial state, Unpaid and Paid.
  direction LR
  state "Open" as s1 {
    state "Unpaid" as s3
    s3 : do / wait for payment
    state "Paid" as s4
    s4 : All is paid.
    [*] --> s3
    s3 --> s4 : payment received [amount is complete] / send receipt
  }
  note right of s1
    entry / reserve stock
    exit / release stock
  end note
  [*] --> s1
  s1 --> [*] : cancel
  %% not shown: transition abort from Unpaid to the final state end with abort, its states lie in different states
`);
    const { nodes, edges } = await read(written);
    expect(nodes.find((n) => n.id === 's3')).toMatchObject({ label: 'Unpaid', parent: 's1' });
    expect(edges.map((e) => e.label)).toContain(
      'payment received [amount is complete] / send receipt',
    );
  });

  it('writes an empty diagram', async () => {
    const written = renderStateDiagramMermaid(stateDiagramKind.create('A'));
    expect(written).toBe('stateDiagram-v2\n  accTitle: A\n  accDescr: An empty state diagram.\n');
    await read(written);
  });

  it('names each transition that Mermaid cannot show in a comment', async () => {
    const written = renderStateDiagramMermaid(
      diagram(
        [
          state('a'),
          state('b', { parent: 'a' }),
          { id: 'i', type: 'initial' },
          { id: 'f', type: 'final' },
        ],
        [
          to('t1', 'a', 'b'),
          to('t2', 'a', 'gone'),
          to('t3', 'f', 'a', { guard: 'g' }),
          to('t4', 'a', 'i'),
        ],
      ),
    );
    expect(written).toContain('%% not shown: transition t1 from a to b, its states lie in');
    expect(written).toContain('from a to gone (unknown), a state it names does not exist');
    expect(written).toContain('from the final state f to a with [g], it starts at a final state');
    expect(written).toContain('from a to the initial state i, it ends at an initial state');
    expect(written).toContain('%% not shown: initial state i without a transition');
    expect((await read(written)).edges).toEqual([]);
  });

  it('writes the texts of initial and final states as comments', async () => {
    const written = renderStateDiagramMermaid(
      diagram(
        [{ id: 'i', type: 'initial', name: 'Start', entry: 'log' }, state('a')],
        [to('t', 'i', 'a')],
      ),
    );
    expect(written).toContain('%% text of initial state i: Start; entry / log\n');
    await read(written);
  });

  it('writes states whose parents are missing or form a circle outside them', async () => {
    const written = renderStateDiagramMermaid(
      diagram([
        state('a', { parent: 'b' }),
        state('b', { parent: 'a' }),
        state('c', { parent: 'a' }),
        state('d', { parent: 'd' }),
        state('e', { parent: 'gone' }),
      ]),
    );
    const { nodes } = await read(written);
    expect(Object.fromEntries(nodes.map((n) => [n.label, n.parent]))).toEqual({
      a: undefined,
      b: undefined,
      c: 's0',
      d: undefined,
      e: undefined,
    });
  });

  it('escapes special characters everywhere, and Mermaid shows them', async () => {
    const all = { description: SPECIAL, entry: SPECIAL, do: SPECIAL, exit: SPECIAL };
    const written = renderStateDiagramMermaid({
      ...diagram(
        [
          state('a', { name: SPECIAL, ...all }),
          state('b', { name: SPECIAL, parent: 'a', ...all }),
          state('c', { name: 'C', parent: 'a' }),
        ],
        [to('t', 'b', 'c', { trigger: SPECIAL, guard: SPECIAL, action: SPECIAL })],
      ),
      name: SPECIAL,
    });
    const { title, nodes, edges } = await read(written);
    expect(title).toBe(SPECIAL);
    const inner = nodes.find((n) => n.id === 's1');
    expect(inner?.label).toBe(SPECIAL);
    expect(inner?.texts).toEqual([
      SPECIAL,
      `entry / ${SPECIAL}`,
      `do / ${SPECIAL}`,
      `exit / ${SPECIAL}`,
    ]);
    expect(edges[0]?.label).toBe(`${SPECIAL} [${SPECIAL}] / ${SPECIAL}`);
  });

  it.each([
    'direction TB',
    'Direction lr',
    'end note',
    'x\nend note\ny',
    '[*]',
    'a --> b',
    '}',
    '{',
    '--',
    '- item',
    '1. item',
    '<<fork>>',
    '[[choice]]',
    '%%{init: {}}%%',
    'style x:#f;',
    'classDef x',
    'state x',
    'note right of s0',
    'as',
    '\n',
  ])('is not broken by the text %j', async (value) => {
    const all = { name: value, description: value, entry: value };
    const written = renderStateDiagramMermaid({
      ...diagram(
        [
          state(value, all),
          state('b', { ...all, parent: value }),
          state('c', { parent: value }),
          { id: 'i', type: 'initial', ...all },
        ],
        [
          to('t', 'b', 'c', { trigger: value, guard: value, action: value }),
          to(value, value, 'b', { trigger: value }),
        ],
      ),
      name: value,
      description: value,
    });
    const { nodes, edges } = await read(written);
    expect(nodes.map((n) => n.id)).toEqual(expect.arrayContaining(['s0', 's1', 's2']));
    expect(edges.filter((e) => e.from === 's1' && e.to === 's2')).toHaveLength(1);
  });

  it('gives Mermaid text that it parses, for any diagram', async () => {
    const named = diagrams.chain((generated) =>
      fc.array(anyText, { minLength: 4, maxLength: 4 }).map((names) => ({
        ...generated,
        states: generated.states.map((s, i) => ({ ...s, name: names[i]! })),
      })),
    );
    await fc.assert(
      fc.asyncProperty(fc.oneof(diagrams, named), async (generated) => {
        const written = renderStateDiagramMermaid(generated);
        await expect(read(written)).resolves.toBeDefined();
      }),
      RUNS,
    );
  }, 600_000);

  it('is the content of the Mermaid exporter', async () => {
    const exporter = stateDiagramKind.exporters.find((e) => e.id === 'mermaid');
    expect(await exporter?.export(sample, { baseName: 'orders' })).toEqual([
      {
        name: 'orders.mmd',
        mediaType: 'text/vnd.mermaid',
        content: renderStateDiagramMermaid(sample),
      },
    ]);
  });
});
