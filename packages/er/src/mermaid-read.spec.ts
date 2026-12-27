// @vitest-environment jsdom
// Mermaid, which checks the inputs, sanitizes labels with DOMPurify, which needs a document.
import {
  CARDINALITIES,
  type ErDiagram,
  erDiagramKind,
  parseErDiagram,
  readErDiagramMermaid,
  renderErDiagramMermaid,
  serializeErDiagram,
} from '@gravionlabs/cartouche-er';
import { DiagramFormatError } from '@gravionlabs/cartouche-format';
import * as fc from 'fast-check';
import mermaid from 'mermaid';
import { describe, expect, it } from 'vitest';
import sample from './testing/shop.er.yaml?raw';
import { RUNS } from './testing-arbitraries';

const read = (...lines: string[]) =>
  readErDiagramMermaid(['erDiagram', ...lines].join('\n'), { name: 'shop' });

/** The same, after Mermaid has taken the input as its own. */
async function accepted(...lines: string[]) {
  await mermaid.parse(['erDiagram', ...lines].join('\n'));
  return read(...lines);
}

/** What reading throws; nothing when it gives a model. */
function thrownBy(input: string): unknown {
  try {
    readErDiagramMermaid(input);
    return undefined;
  } catch (error) {
    return error;
  }
}

describe('readErDiagramMermaid', () => {
  it('reads entities, aliases, attributes with keys and comments, and relationships', async () => {
    const { model, notes } = await accepted(
      '  direction LR',
      '  CUSTOMER["Customer account"] {',
      '    string name PK, FK, UK',
      '    int age',
      '  }',
      '  p[Person]',
      '  "Order line"',
      '  CUSTOMER ||--o{ "Order line" : places',
      '  p }|..|| CUSTOMER : "is a"',
      '  p ||--|| p : ""',
    );
    expect(notes).toEqual([]);
    expect(model).toStrictEqual({
      kind: 'er-diagram',
      version: 1,
      name: 'shop',
      direction: 'left-right',
      entities: [
        {
          id: 'CUSTOMER',
          name: 'Customer account',
          attributes: [
            { name: 'name', type: 'string', key: true, foreign: true, unique: true },
            { name: 'age', type: 'int' },
          ],
        },
        { id: 'p', name: 'Person', attributes: [] },
        { id: 'Order line', name: 'Order line', attributes: [] },
      ],
      relationships: [
        {
          id: 'CUSTOMER-Order line',
          from: 'CUSTOMER',
          to: 'Order line',
          label: 'places',
          identifying: true,
          cardinality: { from: 'one', to: 'zero-or-many' },
        },
        {
          id: 'p-CUSTOMER',
          from: 'p',
          to: 'CUSTOMER',
          label: 'is a',
          cardinality: { from: 'many', to: 'one' },
        },
        {
          id: 'p-p',
          from: 'p',
          to: 'p',
          identifying: true,
          cardinality: { from: 'one', to: 'one' },
        },
      ],
    });
  });

  it.each([
    ['||', 'one'],
    ['one', 'one'],
    ['only one', 'one'],
    ['1', 'one'],
    ['|o', 'zero-or-one'],
    ['o|', 'zero-or-one'],
    ['one or zero', 'zero-or-one'],
    ['zero or one', 'zero-or-one'],
    ['}|', 'many'],
    ['|{', 'many'],
    ['one or more', 'many'],
    ['one or many', 'many'],
    ['many(1)', 'many'],
    ['1+', 'many'],
    ['}o', 'zero-or-many'],
    ['o{', 'zero-or-many'],
    ['zero or more', 'zero-or-many'],
    ['zero or many', 'zero-or-many'],
    ['many(0)', 'zero-or-many'],
    ['many', 'zero-or-many'],
    ['0+', 'zero-or-many'],
    ['ONE OR MORE', 'many'],
  ])('reads the cardinality %j at either end', async (sign, cardinality) => {
    // Mermaid takes `1` before a line only without a space.
    const space = sign === '1' ? '' : ' ';
    const { model } = await accepted(`A ${sign}${space}--${space}${sign} B : x`);
    expect(model.relationships[0]?.cardinality).toEqual({ from: cardinality, to: cardinality });
  });

  it.each([
    ['--', true],
    ['to', true],
    ['..', false],
    ['.-', false],
    ['-.', false],
    ['optionally to', false],
  ])('reads the line %j', async (line, identifying) => {
    const { model } = await accepted(`A one ${line} many B : x`);
    expect(model.relationships[0]?.identifying ?? false).toBe(identifying);
  });

  it('reads signs without spaces, several statements on a line and on the header line', async () => {
    const text = 'erDiagram A||--o{B:has C{string x}';
    await mermaid.parse(text);
    const { model } = readErDiagramMermaid(text);
    expect(model.entities.map((e) => e.name)).toEqual(['A', 'B', 'C']);
    expect(model.name).toBe('Untitled');
    expect(model.relationships).toHaveLength(1);
  });

  it('reads attributes over lines, with generic, sized and backticked words', async () => {
    const { model } = await accepted(
      'A {',
      '  %% a comment',
      '  varchar(255)',
      '    name',
      '    pk',
      '    , uk',
      '  List~int~ items',
      '  decimal[] `a b`',
      '  Map~string,int~ map',
      '}',
    );
    expect(model.entities[0]?.attributes).toEqual([
      { name: 'name', type: 'varchar(255)', key: true, unique: true },
      { name: 'items', type: 'List<int>' },
      { name: 'a b', type: 'decimal[]' },
      { name: 'map', type: 'Map<string,int>' },
    ]);
  });

  it.each([
    ['string? a', { type: 'string' }],
    ['string ?a', { type: 'string' }],
    ['string\n?\n a', { type: 'string' }],
    ['string? a PK "x"', { type: 'string', key: true }],
    ['varchar(3)? a', { type: 'varchar(3)' }],
    ['int[]? a', { type: 'int[]' }],
    ['`my t`? a', { type: 'my t' }],
    ['List~int~? a', { type: 'List<int>' }],
    ['List~int~ ? a', { type: 'List<int>' }],
    ['List~List~int~~? a', { type: 'List<List<int>>' }],
  ])('reads the optional attribute %j', async (line, expected) => {
    const { model } = await accepted('A {', line, '}');
    expect(model.entities[0]?.attributes).toEqual([{ name: 'a', optional: true, ...expected }]);
  });

  it('keeps a `?` within a generic type', async () => {
    const { model } = await accepted('A { List~List~int?~~ a }');
    expect(model.entities[0]?.attributes).toEqual([{ name: 'a', type: 'List<List<int?>>' }]);
  });

  it('reads a comment of an attribute that runs over lines', async () => {
    const { model, notes } = await accepted(
      'A {',
      '  int a "type: map',
      '    %% not a part of it',
      '',
      '    <K>"  int b',
      '}',
    );
    expect(model.entities[0]?.attributes).toEqual([
      { name: 'a', type: 'int' },
      { name: 'b', type: 'int' },
    ]);
    expect(notes).toEqual(['Comments of attributes are left out.']);
    const real = await accepted('A { map_K,_V_ a "type: map<K,', 'V>" }');
    expect(real.model.entities[0]?.attributes).toEqual([{ name: 'a', type: 'map<K, V>' }]);
  });

  it('reads a label of a relationship that runs over lines', async () => {
    const { model } = await accepted('A ||--|| B : "multi', '  line" C', 'C ||--|| D : "x', '"');
    expect(model.relationships.map((r) => r.label)).toEqual(['multi line', 'x']);
    expect(model.entities.map((e) => e.name)).toEqual(['A', 'B', 'C', 'D']);
  });

  it('adds what is said again of an entity, and keeps its first alias', async () => {
    const { model } = await accepted('A[First] { int a }', 'A[Second] { int b }', 'A');
    expect(model.entities).toEqual([
      {
        id: 'A',
        name: 'First',
        attributes: [
          { name: 'a', type: 'int' },
          { name: 'b', type: 'int' },
        ],
      },
    ]);
  });

  it('takes the title, the description and entity codes', async () => {
    const text = [
      '---',
      'title: Before',
      '---',
      'erDiagram',
      'accTitle: The #35;1 shop',
      'accDescr {',
      '  Two',
      '  lines',
      '}',
      'A["#lt;a#gt;"]',
    ].join('\n');
    await mermaid.parse(text);
    const { model } = readErDiagramMermaid(text, { name: 'file' });
    expect(model.name).toBe('The #1 shop');
    expect(model.description).toBe('Two\nlines');
    expect(model.entities[0]?.name).toBe('<a>');
  });

  it('takes a comment as description only in a text of the writer', () => {
    const { model } = read('%% not a description', 'A');
    expect(model.entities[0]).not.toHaveProperty('description');
  });

  it('keeps the type `any` of a text that is not of the writer', () => {
    expect(read('A { any x }').model.entities[0]?.attributes).toEqual([{ name: 'x', type: 'any' }]);
  });

  it.each([
    ['name: first name', 'first_name', 'int', { name: 'first name', type: 'int' }],
    ['type: map<K>', 'a', 'map_K_', { name: 'a', type: 'map<K>' }],
    ['name: a, type: b, type: c d', 'a,_type__b', 'c_d', { name: 'a, type: b', type: 'c d' }],
    ['name: a b, type: c d', 'a_b', 'c_d', { name: 'a b', type: 'c d' }],
  ])('reads the real words back from the comment %j', (comment, name, type, expected) => {
    const { model, notes } = read(`A { ${type} ${name} "${comment}" }`);
    expect(model.entities[0]?.attributes).toEqual([expected]);
    expect(notes).toEqual([]);
  });

  it.each(['the key of it', 'name: what a customer is called', 'type: money'])(
    'leaves out the comment %j and says so',
    (comment) => {
      const { model, notes } = read(`A { int id "${comment}" }`);
      expect(model.entities[0]?.attributes).toEqual([{ name: 'id', type: 'int' }]);
      expect(notes).toEqual(['Comments of attributes are left out.']);
    },
  );

  it('names what is left out, each kind once', async () => {
    const { model, notes } = await accepted(
      '%%{init: {"theme": "dark"}}%%',
      'classDef red fill:#f00',
      'class A red',
      'style A fill:#fff',
      'style B fill:#fff',
      'subgraph Sales',
      '  direction RL',
      '  A:::red',
      '  B { int id "why" }',
      'end',
      'A u--|| B : x',
      'A ||--|| Sales : y',
    );
    expect(notes).toEqual([
      'Styles are left out.',
      'Settings of Mermaid are left out.',
      'Subgraphs are left out; their entities are kept.',
      'Relationships of subgraphs are left out.',
      'Comments of attributes are left out.',
      'Parent markers (u) are read as exactly one.',
    ]);
    expect(model.entities.map((e) => e.name)).toEqual(['A', 'B']);
    expect(model.relationships).toHaveLength(1);
    expect(model).not.toHaveProperty('direction');
  });

  it.each([
    ['', 1, 1],
    ['classDiagram', 1, 1],
    ['erDiagram\n  A ||-- B : x', 2, 10],
    ['erDiagram\n  A ||--x{ B : y', 2, 9],
    ['erDiagram\n  A || B : x', 2, 8],
    ['erDiagram\n  A ||--|| B', 2, 13],
    ['erDiagram\n  A ||--|| B :', 2, 15],
    ['erDiagram\n  A -> B', 2, 6],
    ['erDiagram\n  A {\n    int\n  }', 4, 3],
    ['erDiagram\n  A {\n    int a PK FK\n  }', 3, 14],
    ['erDiagram\n  A {\n    int a PK,\n  }', 4, 3],
    ['erDiagram\n  A {\n    int a', 3, 10],
    ['erDiagram\n  A {\n    PK a\n  }', 3, 5],
    ['erDiagram\n  A {\n    List~int a\n  }', 3, 5],
    ['erDiagram\n  A {\n    int a "x\n  }', 3, 11],
    ['erDiagram\n  A ||--|| B : "x\ny', 2, 16],
    ['erDiagram\n  A ||--|| B : "x\ny" }', 3, 4],
    ['erDiagram\n  "A', 2, 3],
    ['erDiagram\n  A[B', 2, 6],
    ['erDiagram\n  end ', 2, 3],
    ['erDiagram\n  subgraph s\n  A', 3, 4],
    ['erDiagram\n  accDescr {\n  x', 3, 4],
  ])('names line and column of the error in %j', (input, line, column) => {
    const error = thrownBy(input);
    expect(error).toBeInstanceOf(DiagramFormatError);
    expect((error as DiagramFormatError).range).toMatchObject({ line, column });
  });

  it('is the importer of the kind', async () => {
    const [importer] = erDiagramKind.importers!;
    expect(importer?.filePatterns).toEqual(['*.mmd', '*.mermaid']);
    expect(importer?.accepts?.([{ name: 'a.mmd', content: '%% x\nerDiagram' }])).toBe(true);
    expect(importer?.accepts?.([{ name: 'a.mmd', content: 'classDiagram' }])).toBe(false);
    const { model } = await importer!.import([{ name: 'a.mmd', content: 'erDiagram' }]);
    expect(model.name).toBe('a');
  });

  it('reads the sample as it was written', () => {
    const original = parseErDiagram(sample);
    const { model, notes } = readErDiagramMermaid(renderErDiagramMermaid(original));
    expect(notes).toEqual([]);
    expect(withoutIds(model)).toStrictEqual(withoutIds(written(original)));
  });
});

/** A copy without these fields. */
const without = <T extends object>(element: T, ...fields: string[]): T =>
  Object.fromEntries(Object.entries(element).filter(([key]) => !fields.includes(key))) as T;

/** The diagram without what the writer leaves out. */
function written(diagram: ErDiagram): ErDiagram {
  return without(
    {
      ...diagram,
      entities: diagram.entities.map((entity) =>
        without(
          { ...entity, attributes: entity.attributes.map((a) => without(a, 'optional')) },
          'color',
          'position',
        ),
      ),
    },
    'spacing',
  );
}

/** The diagram with the places of entities for their ids. */
function withoutIds({ entities, relationships, ...diagram }: ErDiagram) {
  const at = new Map(entities.map(({ id }, i) => [id, i]));
  return {
    ...diagram,
    entities: entities.map((entity) => without(entity, 'id')),
    relationships: relationships.map((relationship) => ({
      ...without(relationship, 'id'),
      from: at.get(relationship.from),
      to: at.get(relationship.to),
    })),
  };
}

/** Text as Mermaid can hold it: on one line, without space around it or control characters. */
const value = fc
  .oneof(
    fc.string({ unit: 'grapheme', maxLength: 10 }),
    fc.constantFrom(
      'a "b" <c> #35; ~d~ *e* {f} (g) : h',
      'direction LR',
      'Order line',
      'any',
      'PK',
      'first name',
      'a, type: b',
      'name: x',
      'end',
      '1st',
    ),
  )
  .map((v) =>
    v
      .replace(/\s+/g, ' ')
      .replace(/\p{Cc}/gu, '')
      .replace(/%(?=%)/g, '% ')
      .trim(),
  )
  .filter((v) => v !== '');
const set = fc.constant(true as const);
const cardinality = fc.constantFrom(...CARDINALITIES);
const some = <T>(item: fc.Arbitrary<T>) => fc.array(item, { maxLength: 3 });

/** Any diagram that the writer can express. */
const diagrams: fc.Arbitrary<ErDiagram> = fc
  .record(
    {
      name: value,
      description: value,
      direction: fc.constantFrom('top-bottom' as const, 'left-right' as const),
      entities: some(
        fc.record(
          {
            name: value,
            description: value,
            attributes: some(
              fc.record(
                {
                  name: value,
                  type: fc.oneof(fc.constant(''), value),
                  key: set,
                  foreign: set,
                  unique: set,
                },
                { requiredKeys: ['name', 'type'], noNullPrototype: true },
              ),
            ),
          },
          { requiredKeys: ['name', 'attributes'], noNullPrototype: true },
        ),
      ),
    },
    { requiredKeys: ['name', 'entities'], noNullPrototype: true },
  )
  .chain((diagram) => {
    const entities = diagram.entities.map((e, i) => ({ ...e, id: `e${i}` }));
    const end = fc.constantFrom(...(entities.length > 0 ? entities.map((e) => e.id) : ['']));
    return fc
      .array(
        fc.record(
          {
            from: end,
            to: end,
            label: value,
            identifying: set,
            cardinality: fc.record(
              { from: cardinality, to: cardinality },
              { noNullPrototype: true },
            ),
          },
          { requiredKeys: ['from', 'to', 'cardinality'], noNullPrototype: true },
        ),
        { maxLength: entities.length > 0 ? 3 : 0 },
      )
      .map((relationships): ErDiagram => ({
        ...diagram,
        kind: 'er-diagram',
        version: 1,
        entities,
        relationships: relationships.map((r, i) => ({ ...r, id: `r${i}` })),
      }));
  });

describe('Mermaid, property-based', () => {
  it('reads back what the writer wrote', () => {
    fc.assert(
      fc.property(diagrams, (diagram) => {
        const { model, notes } = readErDiagramMermaid(renderErDiagramMermaid(diagram), {
          name: diagram.name,
        });
        expect(withoutIds(model)).toStrictEqual(withoutIds(diagram));
        expect(notes).toEqual([]);
      }),
      RUNS,
    );
  }, 30_000);

  const piece = fc.oneof(
    fc.constantFrom(
      'A',
      'B',
      ' ',
      '\n',
      '{',
      '}',
      '[',
      ']',
      '"',
      ':',
      ':::',
      ',',
      '~',
      '`',
      '%%',
      '%%{',
      '}%%',
      '||',
      'o{',
      '}|',
      'u',
      '1',
      'one',
      '--',
      '..',
      'to',
      'PK',
      'int',
      '.',
      '-',
      '#35;',
      'style ',
      'subgraph ',
      'end',
      'direction ',
      'TB',
      'accDescr',
      'accTitle',
      '---',
    ),
    fc.string({ unit: 'binary', maxLength: 4 }),
  );

  it('gives a model that can be saved, or a format error with a position, for any text', () => {
    fc.assert(
      fc.property(fc.array(piece, { maxLength: 30 }), fc.boolean(), (parts, headed) => {
        const input = (headed ? 'erDiagram\n' : '') + parts.join('');
        const error = thrownBy(input);
        const model = error === undefined ? readErDiagramMermaid(input).model : undefined;
        expect(
          error === undefined ||
            (error instanceof DiagramFormatError && (error.range?.line ?? 0) > 0),
        ).toBe(true);
        expect(model && parseErDiagram(serializeErDiagram(model))).toStrictEqual(model);
      }),
      { numRuns: 2000 },
    );
  }, 30_000);

  it.each([
    ['spaces', ' '.repeat(200_000) + 'x'],
    ['a long name', 'a.'.repeat(100_000)],
    ['relationships', 'A ||--|| B : x\n'.repeat(20_000)],
    ['statements on one line', 'A '.repeat(100_000)],
    ['attributes on one line', `A {${'int a '.repeat(50_000)}}`],
    ['generics on one line', `A {${'L~a~ b '.repeat(30_000)}}`],
    ['tildes', `A {${'~'.repeat(200_001)}`],
    ['open quotes', `A ${'"'.repeat(200_001)}`],
    ['an open entity', `A {${'\n'.repeat(100_000)}`],
    ['an open label over many lines', `A ||--|| B : "${'x\n'.repeat(100_000)}`],
    ['many labels over two lines', 'A ||--|| B : "x\ny"\n'.repeat(20_000)],
    ['a comment of many types', `A { int a "name: ${', type: '.repeat(30_000)}" }`],
    ['spaces after direction', `direction${' '.repeat(200_000)}x`],
    ['a list of styles', `A:::${'a , '.repeat(50_000)}`],
    ['directives', '%%{a}%% '.repeat(30_000)],
    ['subgraphs', 'subgraph a\n'.repeat(30_000)],
  ])('takes no longer than linear for %s', (_, body) => {
    const start = Date.now();
    const error = thrownBy(`erDiagram\n${body}`);
    expect(error === undefined || error instanceof DiagramFormatError).toBe(true);
    expect(Date.now() - start).toBeLessThan(2000);
  });
});
