// @vitest-environment jsdom
// Mermaid sanitizes labels with DOMPurify, which needs a document.
import {
  parseUseCaseDiagram,
  renderUseCaseDiagramMermaid,
  useCaseDiagramKind,
  type UseCaseDiagram,
  type UseCaseElement,
  type UseCaseRelation,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import mermaid from 'mermaid';
import { describe, expect, it } from 'vitest';
import { RUNS, text as anyText } from '../testing-arbitraries';
import { diagrams } from './arbitraries';

const SPECIAL =
  'a "b" \'c\' <d> & #e; #quot; `f` \\g ~h~ *i* $j$ %% {k} (l) [m]: n; o | p / q __init__ _x_';

/** What Mermaid reads from the text; it throws when its parser refuses it. */
async function read(source: string) {
  await mermaid.parse(source);
  const { db } = (await mermaid.mermaidAPI.getDiagramFromText(source)) as unknown as {
    db: {
      getAccTitle(): string;
      getDirection(): string;
      getData(): {
        nodes: {
          id: string;
          label?: string;
          shape?: string;
          isGroup?: boolean;
          parentId?: string;
        }[];
        edges: {
          start: string;
          end: string;
          label?: string;
          pattern?: string;
          arrowTypeEnd?: string;
        }[];
      };
    };
  };
  // Mermaid keeps entity codes in a form of its own until it draws.
  const shown = (value: string) =>
    value.replace(/ﬂ°°(\d+)¶ß/g, (_, code: string) => String.fromCharCode(Number(code)));
  const { nodes, edges } = db.getData();
  return {
    title: shown(db.getAccTitle()),
    direction: db.getDirection(),
    nodes: new Map(
      nodes.map((n) => [
        n.id,
        { label: shown(n.label ?? ''), shape: n.shape, group: n.isGroup, parent: n.parentId },
      ]),
    ),
    edges: edges.map((e) => ({
      from: e.start,
      to: e.end,
      label: shown(e.label ?? ''),
      pattern: e.pattern,
      head: e.arrowTypeEnd,
    })),
  };
}

function diagram(elements: UseCaseElement[], relations: UseCaseRelation[] = []): UseCaseDiagram {
  return { ...useCaseDiagramKind.create('A'), elements, relations };
}

const sample = parseUseCaseDiagram(`kind: use-case-diagram
version: 1
name: Shop
direction: left-right
elements:
  - id: member
    type: actor
    name: Member
  - id: bank
    type: actor
    name: Bank
    stereotype: system
  - id: shop
    type: system
    name: Web shop
  - id: order
    name: Place an order
    parent: shop
  - id: pay
    name: Pay
    parent: shop
  - id: coupon
    name: Redeem a coupon
    parent: shop
  - id: help
    name: Ask for help
  - id: later
    type: system
    name: Later
relations:
  - id: orders
    kind: association
    from: member
    to: order
  - id: paid
    kind: association
    from: bank
    to: pay
    label: by card
  - id: payment
    kind: include
    from: order
    to: pay
  - id: discount
    kind: extend
    from: coupon
    to: order
    label: has a coupon
  - id: kind-of
    kind: generalization
    from: coupon
    to: help
  - id: special
    kind: generalization
    from: bank
    to: member
    label: also
`);

describe('renderUseCaseDiagramMermaid', () => {
  it('writes a flowchart with systems, use cases, actors and the lines of the relations', async () => {
    const written = renderUseCaseDiagramMermaid(sample);
    expect(written.replace(/^ {2}accDescr: .*\n/m, '')).toBe(`flowchart LR
  accTitle: Shop
  n0(("Member"))
  n1(("«system»<br/>Bank"))
  subgraph n2["Web shop"]
    n3(["Place an order"])
    n4(["Pay"])
    n5(["Redeem a coupon"])
  end
  n6(["Ask for help"])
  subgraph n7["Later"]
  end
  n0 --- n3
  n1 ---|"by card"| n4
  n3 -.->|"«include»"| n4
  n5 -.->|"«extend» has a coupon"| n3
  n5 -->|"is a"| n6
  n1 -->|"is a also"| n0
`);
    const { direction, nodes, edges } = await read(written);
    expect(direction).toBe('LR');
    expect(nodes.get('n0')).toMatchObject({ shape: 'circle', label: 'Member' });
    expect(nodes.get('n2')).toMatchObject({ group: true, label: 'Web shop' });
    expect(nodes.get('n3')).toMatchObject({ shape: 'stadium', parent: 'n2' });
    expect(nodes.get('n6')?.parent).toBeUndefined();
    expect(edges.map((e) => [e.pattern, e.head])).toEqual([
      ['normal', 'none'],
      ['normal', 'none'],
      ['dotted', 'arrow_point'],
      ['dotted', 'arrow_point'],
      ['normal', 'arrow_point'],
      ['normal', 'arrow_point'],
    ]);
  });

  it('writes an empty diagram, top to bottom', async () => {
    const written = renderUseCaseDiagramMermaid(useCaseDiagramKind.create('A'));
    expect(written).toBe('flowchart TB\n  accTitle: A\n  accDescr: An empty use case diagram.\n');
    await read(written);
  });

  it('names what a flowchart cannot show in comments', async () => {
    const written = renderUseCaseDiagramMermaid(
      diagram(
        [
          { id: 's', type: 'system', name: 'S', description: 'first\nstep' },
          { id: 'u', type: 'use-case', name: 'U', parent: 's' },
        ],
        [
          { id: 'in', kind: 'association', from: 'u', to: 's', label: 'l' },
          { id: 'lost', kind: 'include', from: 'u', to: 'gone' },
        ],
      ),
    );
    expect(written).toContain('%% not shown: description of S: first step\n');
    expect(written).toContain(
      '%% not shown: association relation in from U to S with l, one of its ends lies in the other\n',
    );
    expect(written).toContain(
      '%% not shown: include relation lost from U to gone (unknown), an element it names does not exist\n',
    );
    expect((await read(written)).edges).toEqual([]);
  });

  it('writes every element once, also with parents that do not fit', async () => {
    const { nodes } = await read(
      renderUseCaseDiagramMermaid(
        diagram([
          { id: 'u', type: 'use-case', name: 'U' },
          { id: 'a', type: 'actor', name: 'A', parent: 's' },
          { id: 'b', type: 'use-case', name: 'B', parent: 'u' },
          { id: 'c', type: 'use-case', name: 'C', parent: 'gone' },
          { id: 's', type: 'system', name: 'S', parent: 's' },
        ]),
      ),
    );
    expect([...nodes.keys()].sort()).toEqual(['n0', 'n1', 'n2', 'n3', 'n4']);
    expect([...nodes.values()].every((n) => !n.parent)).toBe(true);
  });

  it('escapes special characters everywhere, and Mermaid shows them', async () => {
    const written = renderUseCaseDiagramMermaid({
      ...diagram(
        [
          { id: 's', type: 'system', name: SPECIAL, description: SPECIAL },
          { id: 'u', type: 'use-case', name: SPECIAL, parent: 's' },
          { id: 'a', type: 'actor', name: SPECIAL },
        ],
        [{ id: 't', kind: 'association', from: 'a', to: 'u', label: SPECIAL }],
      ),
      name: SPECIAL,
    });
    const { title, nodes, edges } = await read(written);
    expect(title).toBe(SPECIAL);
    expect([...nodes.values()].map((n) => n.label)).toEqual([SPECIAL, SPECIAL, SPECIAL]);
    expect(edges[0]?.label).toBe(SPECIAL);
  });

  it.each([
    'direction TB',
    'Direction lr',
    'end',
    'subgraph x',
    'a --> b',
    'x"]\nn9["y',
    '}',
    '- item',
    '1. item',
    '`**md**`',
    '<br/>',
    '»<br/>«',
    '@{ shape: fork }',
    '%%{init: {}}%%',
    'style n0 fill:#f;',
    ' ',
    '\n',
  ])('is not broken by the text %j', async (value) => {
    const written = renderUseCaseDiagramMermaid({
      ...diagram(
        [
          { id: value, type: 'system', name: value, description: value },
          { id: 'u', type: 'use-case', name: value, parent: value },
          { id: 'a', type: 'actor', name: value, stereotype: value },
        ],
        [
          { id: value, kind: 'extend', from: 'a', to: 'u', label: value },
          { id: 't', kind: 'include', from: value, to: 'gone', label: value },
        ],
      ),
      name: value,
      description: value,
    });
    const { nodes, edges } = await read(written);
    expect([...nodes.keys()].sort()).toEqual(['n0', 'n1', 'n2']);
    expect(edges.map(({ from, to }) => [from, to])).toEqual([['n2', 'n1']]);
  });

  it('gives Mermaid text that it parses, for any diagram', async () => {
    await fc.assert(
      fc.asyncProperty(
        diagrams,
        fc.array(anyText, { minLength: 4, maxLength: 4 }),
        async (generated, texts) => {
          // Also with names, stereotypes and labels of only white space or empty.
          const renamed: UseCaseDiagram = {
            ...generated,
            elements: generated.elements.map((element, i) => ({
              ...element,
              name: texts[i]!,
              description: texts[(i + 1) % 4]!,
              ...(element.type === 'actor' ? { stereotype: texts[(i + 2) % 4]! } : {}),
            })),
            relations: generated.relations.map((r, i) => ({ ...r, label: texts[i]! })),
          };
          for (const model of [generated, renamed]) {
            await expect(read(renderUseCaseDiagramMermaid(model))).resolves.toBeDefined();
          }
        },
      ),
      RUNS,
    );
  }, 600_000);

  it('is the content of the Mermaid exporter', async () => {
    const exporter = useCaseDiagramKind.exporters.find((e) => e.id === 'mermaid');
    expect(await exporter?.export(sample, { baseName: 'shop' })).toEqual([
      {
        name: 'shop.mmd',
        mediaType: 'text/vnd.mermaid',
        content: renderUseCaseDiagramMermaid(sample),
      },
    ]);
  });
});
