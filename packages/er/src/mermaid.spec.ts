// @vitest-environment jsdom
// Mermaid sanitizes labels with DOMPurify, which needs a document.
import {
  CARDINALITIES,
  type ErDiagram,
  erDiagramKind,
  parseErDiagram,
  readErDiagramMermaid,
  renderErDiagramMermaid,
} from '@gravionlabs/cartouche-er';
import * as fc from 'fast-check';
import mermaid from 'mermaid';
import { describe, expect, it } from 'vitest';
import { nonEmpty, RUNS } from './testing-arbitraries';
import { diagrams } from './testing-diagrams';

const SPECIAL =
  'a "b" \'c\' <d> & #e; #quot; `f` \\g ~h~ *i* $j$ %% {k} (l) [m]: n | o __init__ _x_';

/** What Mermaid reads from the text; it throws when its parser refuses it. */
async function read(text: string) {
  await mermaid.parse(text);
  const { db } = (await mermaid.mermaidAPI.getDiagramFromText(text)) as unknown as {
    db: {
      getAccTitle(): string;
      getAccDescription(): string;
      getEntities(): Map<
        string,
        {
          id: string;
          label: string;
          alias: string;
          attributes: { type: string; name: string; keys: string[]; comment: string }[];
        }
      >;
      getRelationships(): {
        entityA: string;
        entityB: string;
        roleA: string;
        relSpec: { cardA: string; cardB: string; relType: string };
      }[];
    };
  };
  // Mermaid keeps entity codes in a form of its own until it draws.
  const shown = (value: string) =>
    value.replace(/ﬂ°°(\d+)¶ß/g, (_, code: string) => String.fromCharCode(Number(code)));
  const entities = [...db.getEntities().values()];
  const nameOf = new Map(entities.map((e) => [e.id, shown(e.alias || e.label)]));
  return {
    title: shown(db.getAccTitle()),
    description: shown(db.getAccDescription()),
    entities: entities.map((e) => ({
      name: shown(e.alias || e.label),
      // Mermaid keeps the attributes of a block from the last to the first.
      attributes: [...e.attributes].reverse().map((a) => ({
        type: a.type,
        name: a.name,
        keys: a.keys,
        comment: shown(a.comment.replaceAll('"', '')),
      })),
    })),
    relationships: db.getRelationships().map((r) => ({
      from: nameOf.get(r.entityA),
      to: nameOf.get(r.entityB),
      label: shown(r.roleA.replaceAll('"', '')),
      // Mermaid's `cardB` is the mark next to the first entity of the line.
      cardinality: [r.relSpec.cardB, r.relSpec.cardA],
      line: r.relSpec.relType,
    })),
  };
}

const empty = () => erDiagramKind.create('A');

const entity = (id: string, name = id) => ({ id, name, attributes: [] });

const sample = parseErDiagram(`
kind: er-diagram
version: 1
name: Shop
description: What is sold.
direction: left-right
entities:
  - id: c
    name: Customer
    description: Who buys.
    attributes:
      - { name: id, type: uuid, key: true }
      - { name: email, type: varchar(255), unique: true }
      - { name: phone, optional: true }
  - id: l
    name: Order line
    attributes:
      - { name: customer_id, type: uuid, key: true, foreign: true, unique: true }
relationships:
  - id: r
    from: c
    to: l
    label: places
    cardinality: { from: one, to: zero-or-many }
  - id: s
    from: l
    to: c
    identifying: true
    cardinality: { from: many, to: zero-or-one }
`);

describe('renderErDiagramMermaid', () => {
  it('writes entities, attributes, descriptions and relationships', async () => {
    const text = renderErDiagramMermaid(sample);
    expect(text).toBe(
      [
        'erDiagram',
        '  accTitle: Shop',
        '  accDescr: What is sold. 2 entities and 2 relationships.',
        '  direction LR',
        '  %% Who buys.',
        '  Customer {',
        '    uuid id PK',
        '    varchar(255) email UK',
        '    any phone',
        '  }',
        '  e0["Order line"] {',
        '    uuid customer_id PK, FK, UK',
        '  }',
        '  Customer ||..o{ e0 : "places"',
        '  e0 }|--o| Customer : ""',
        '',
      ].join('\n'),
    );
    const result = await read(text);
    expect(result.entities.map((e) => e.name)).toEqual(['Customer', 'Order line']);
    expect(result.entities[1]?.attributes[0]?.keys).toEqual(['PK', 'FK', 'UK']);
    expect(result.relationships).toEqual([
      {
        from: 'Customer',
        to: 'Order line',
        label: 'places',
        cardinality: ['ONLY_ONE', 'ZERO_OR_MORE'],
        line: 'NON_IDENTIFYING',
      },
      {
        from: 'Order line',
        to: 'Customer',
        label: '',
        cardinality: ['ONE_OR_MORE', 'ZERO_OR_ONE'],
        line: 'IDENTIFYING',
      },
    ]);
  });

  it('writes each cardinality at either end', async () => {
    const relationships = CARDINALITIES.flatMap((from) =>
      CARDINALITIES.map((to) => ({
        id: `${from} ${to}`,
        from: 'a',
        to: 'b',
        cardinality: { from, to },
      })),
    );
    const result = await read(
      renderErDiagramMermaid({
        ...empty(),
        entities: [entity('a'), entity('b')],
        relationships,
      }),
    );
    const expected = {
      one: 'ONLY_ONE',
      'zero-or-one': 'ZERO_OR_ONE',
      many: 'ONE_OR_MORE',
      'zero-or-many': 'ZERO_OR_MORE',
    };
    expect(result.relationships.map((r) => r.cardinality)).toEqual(
      relationships.map((r) => [expected[r.cardinality.from], expected[r.cardinality.to]]),
    );
  });

  it('writes an empty diagram', async () => {
    const text = renderErDiagramMermaid(empty());
    expect(text).toBe(
      'erDiagram\n  accTitle: A\n  accDescr: An empty entity-relationship diagram.\n',
    );
    await read(text);
  });

  it.each([
    'one',
    'many-things',
    'only',
    'to',
    'u',
    'class',
    'classDef',
    'style',
    'subgraph',
    'end',
    'erDiagram',
    'direction',
    'accTitle',
    'accDescr',
    'ACCDESCR',
    'oneé',
    '1st',
    '_x_',
    'two words',
    'a.b',
    'e0',
    'Order_line',
    'Bestellung',
    'Kundenübersicht',
    '顧客',
  ])('writes the entity name %j so that Mermaid shows it', async (name) => {
    const diagram: ErDiagram = {
      ...empty(),
      entities: [
        { ...entity('a', name), attributes: [{ name: 'id', type: 'uuid' }] },
        entity('b', 'TBox'),
        entity('c', 'not safe'),
      ],
      relationships: [
        { id: 'r', from: 'a', to: 'c', cardinality: { from: 'one', to: 'one' } },
        { id: 's', from: 'b', to: 'a', label: 'l', cardinality: { from: 'one', to: 'many' } },
      ],
    };
    const result = await read(renderErDiagramMermaid(diagram));
    expect(result.entities.map((e) => e.name)).toEqual([name, 'TBox', 'not safe']);
    expect(result.entities[0]?.attributes).toMatchObject([{ type: 'uuid', name: 'id' }]);
    expect(result.relationships).toMatchObject([
      { from: name, to: 'not safe' },
      { from: 'TBox', to: name },
    ]);
  });

  it('keeps entities of the same name apart', async () => {
    const text = renderErDiagramMermaid({
      ...empty(),
      entities: [entity('a', 'X'), entity('b', 'X'), entity('c', 'e0')],
    });
    expect(text).toContain('  e1["X"]\n  e2["X"]\n  e0\n');
    expect((await read(text)).entities.map((e) => e.name)).toEqual(['X', 'X', 'e0']);
  });

  it.each([
    ['first name', 'first_name'],
    ['2fa', '_2fa'],
    ['PK', '_PK'],
    ['uk-code', '_uk-code'],
    ['*id', '_id'],
    ['map<K, V>', 'map_K,_V_'],
    [SPECIAL, undefined],
  ])('gives the attribute %j a safe word and keeps it in the comment', async (value, safe) => {
    const result = await read(
      renderErDiagramMermaid({
        ...empty(),
        entities: [{ ...entity('a'), attributes: [{ name: value, type: value, key: true }] }],
      }),
    );
    const [attribute] = result.entities[0]!.attributes;
    expect(attribute).toMatchObject(safe ? { type: safe, name: safe } : {});
    expect(attribute?.comment).toBe(`name: ${value}, type: ${value}`);
    expect(attribute?.keys).toEqual(['PK']);
  });

  it('puts a type that is `any` in the comment, to tell it from no type', () => {
    const text = renderErDiagramMermaid({
      ...empty(),
      entities: [{ ...entity('a'), attributes: [{ name: 'x', type: 'any' }] }],
    });
    expect(text).toContain('any x "type#58; any"');
    expect(readErDiagramMermaid(text).model.entities[0]?.attributes).toEqual([
      { name: 'x', type: 'any' },
    ]);
  });

  it('escapes special characters everywhere, and Mermaid shows them', async () => {
    const value = `${SPECIAL} %%{init: {"theme": "dark"}}%% direction LR`;
    const result = await read(
      renderErDiagramMermaid({
        ...erDiagramKind.create(`${value}\nname`),
        description: value,
        entities: [{ ...entity('a', value), description: `${value}\nsecond line` }],
        relationships: [
          { id: 'r', from: 'a', to: 'a', label: value, cardinality: { from: 'one', to: 'one' } },
        ],
      }),
    );
    expect(result.title).toBe(`${value} name`);
    expect(result.description).toContain(value);
    expect(result.entities.map((e) => e.name)).toEqual([value]);
    expect(result.relationships.map((r) => r.label)).toEqual([value]);
  });

  it('leaves out a relationship to an unknown entity', async () => {
    const text = renderErDiagramMermaid({
      ...empty(),
      entities: [entity('a')],
      relationships: [{ id: 'r', from: 'a', to: 'gone', cardinality: { from: 'one', to: 'one' } }],
    });
    expect(text).not.toContain('gone');
    expect((await read(text)).relationships).toEqual([]);
  });

  it('writes what Mermaid parses, whatever the diagram', async () => {
    // Words that Mermaid reads in a way of its own, on top of the awkward texts.
    const word = fc.constantFrom(
      'one',
      'many',
      'to',
      'end',
      'class',
      'style',
      'direction',
      'mydirection',
      'accTitle',
      'accDescr',
      'TB',
      'PK',
      'FK',
      'UK',
      'u',
      '1',
      'e0',
      'é',
      '×',
      'ª',
      '%%',
      '%%{',
      '}%%',
      '"',
      '`',
      '#',
      ';',
      ':',
      '{',
      '}',
      '|',
      '~',
      '\b',
      '\u0000',
    );
    const names = fc.oneof(
      nonEmpty,
      fc.array(word, { minLength: 1, maxLength: 4 }).map((parts) => parts.join('')),
      fc.array(word, { minLength: 1, maxLength: 4 }).map((parts) => parts.join(' ')),
    );
    const renamed = fc
      .tuple(diagrams, fc.array(names, { minLength: 8, maxLength: 8 }))
      .map(([diagram, [a, b, c, d, e, f, g, h]]): ErDiagram => ({
        ...diagram,
        entities: diagram.entities.map((item, i) => ({
          ...item,
          name: [a, b, c][i] ?? item.name,
          description: h!,
          attributes: item.attributes.map((x) => ({ ...x, name: d!, type: e! })),
        })),
        relationships: diagram.relationships.map((item, i) => ({
          ...item,
          label: [f, g][i] ?? item.label ?? '',
        })),
      }));
    await fc.assert(
      fc.asyncProperty(fc.oneof(diagrams, renamed), async (diagram) => {
        const result = await read(renderErDiagramMermaid(diagram));
        const ids = new Set(diagram.entities.map((e) => e.id));
        expect(result.entities.map((e) => e.attributes.length)).toEqual(
          diagram.entities.map((e) => e.attributes.length),
        );
        expect(result.relationships).toHaveLength(
          diagram.relationships.filter((r) => ids.has(r.from) && ids.has(r.to)).length,
        );
      }),
      RUNS,
    );
  }, 60_000);

  it('is the content of the Mermaid exporter', async () => {
    const exporter = erDiagramKind.exporters.find((e) => e.id === 'mermaid');
    expect(await exporter?.export(sample, { baseName: 'shop' })).toEqual([
      {
        name: 'shop.mmd',
        mediaType: 'text/vnd.mermaid',
        content: renderErDiagramMermaid(sample),
      },
    ]);
  });
});
