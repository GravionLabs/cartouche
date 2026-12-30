import { DiagramFormatError, YAML_LIMITS } from '@gravionlabs/cartouche-format';
import {
  isFragment,
  isRef,
  parseSequenceDiagram,
  readSequenceDiagramPlantUml,
  renderSequenceDiagramPlantUml,
  type SequenceDiagram,
  sequenceDiagramKind,
  sequenceDiagramViewKind,
  serializeSequenceDiagram,
  type SequenceItem,
} from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';
import everything from './__snapshots__/everything.puml?raw';

const diagram = (...lines: string[]) => ['@startuml', ...lines, '@enduml'].join('\n');

/** Reads into a diagram that can be saved and opened. */
function read(...lines: string[]) {
  const result = readSequenceDiagramPlantUml(diagram(...lines), { name: 'shop' });
  expect(parseSequenceDiagram(serializeSequenceDiagram(result.model))).toEqual(result.model);
  return result;
}

function thrownBy(text: string): unknown {
  try {
    readSequenceDiagramPlantUml(text);
  } catch (error) {
    return error;
  }
  return undefined;
}

/** `[from, to, kind, text, activate]` of each message; the name of a fragment or reference. */
const messagesOf = (items: readonly SequenceItem[]) =>
  items.map((m) =>
    isFragment(m)
      ? m.fragment
      : isRef(m)
        ? m.ref
        : [m.from, m.to, m.kind, m.text ?? '', m.activate ?? false],
  );

describe('readSequenceDiagramPlantUml', () => {
  it('reads every kind of participant, with quoted names and aliases in both orders', () => {
    const { model, notes } = read(
      'actor A',
      'participant "Web shop" as W',
      'boundary B as "The edge"',
      'control Controller as C',
      'entity "Order"',
      'database D as Store',
    );

    expect(model.participants).toEqual([
      { id: 'A', name: 'A', kind: 'actor' },
      { id: 'W', name: 'Web shop', kind: 'participant' },
      { id: 'B', name: 'The edge', kind: 'boundary' },
      // Of two plain names the first is shown.
      { id: 'C', name: 'Controller', kind: 'control' },
      { id: 'Order', name: 'Order', kind: 'entity' },
      { id: 'Store', name: 'D', kind: 'database' },
    ]);
    expect(notes).toEqual([]);
    expect(model.name).toBe('shop');
  });

  it('adds a participant of a message where it is used first', () => {
    const { model } = read('C -> "A b"', 'participant B', 'B -> C', 'note over D : n');

    expect(model.participants.map((p) => p.name)).toEqual(['C', 'A b', 'B', 'D']);
  });

  it.each([
    ['A -> B', 'A', 'B', 'sync'],
    ['A ->> B', 'A', 'B', 'async'],
    ['A --> B', 'A', 'B', 'reply'],
    ['A -->> B', 'A', 'B', 'reply'],
    ['A <- B', 'B', 'A', 'sync'],
    ['A <<- B', 'B', 'A', 'async'],
    ['A <-- B', 'B', 'A', 'reply'],
    ['A<<--B', 'B', 'A', 'reply'],
  ])('reads %s', (line, from, to, kind) => {
    const { model } = read('participant A', 'participant B', `${line} : a : b\\nc`);

    expect(messagesOf(model.messages)).toEqual([[from, to, kind, 'a : b\nc', false]]);
  });

  it('takes a participant that is called like a keyword', () => {
    const { model } = read('end -> box', 'note -> end : x');

    expect(model.participants.map((p) => p.name)).toEqual(['end', 'box', 'note']);
  });

  it('gives a message after create and before destroy of its receiver that kind', () => {
    const { model, notes } = read(
      'create control "New one" as N',
      'A -> N',
      'create M',
      'A -->> M',
      'A -> N : bye',
      'destroy N',
    );

    expect(messagesOf(model.messages)).toEqual([
      ['A', 'N', 'create', '', false],
      ['A', 'M', 'create', '', false],
      ['A', 'N', 'destroy', 'bye', false],
    ]);
    expect(model.participants[0]).toEqual({ id: 'N', name: 'New one', kind: 'control' });
    expect(notes).toEqual([]);
  });

  it.each([
    [['create B']],
    [['create B', 'B -> A']],
    [['destroy B']],
    [['A -> B', 'destroy A']],
    [['A -> B', 'destroy B', 'destroy B']],
  ])('notes a create or destroy without a message: %j', (lines) => {
    expect(read(...lines).notes).toEqual([
      'A create or destroy without a message to its participant is left out.',
    ]);
  });

  it('activates the receiver of the message before', () => {
    const { model, notes } = read(
      'A -> B',
      'activate B',
      'B --> A',
      'deactivate B',
      'A -> B',
      'activate B',
      'deactivate B',
    );

    expect(model.messages.map((m) => !isFragment(m) && !isRef(m) && m.activate)).toEqual([
      true,
      undefined,
      true,
    ]);
    expect(notes).toEqual([]);
  });

  it.each([
    [['activate B']],
    [['A -> B', 'activate A']],
    [['A -> B', 'activate B', 'activate B']],
    [['A -> B', 'loop', 'activate B', 'end']],
    [['A -> B', 'ref over A : x', 'activate B']],
  ])('notes an activation that no message starts: %j', (lines) => {
    expect(read(...lines).notes).toEqual([
      'Activations that no message to their participant starts are left out.',
    ]);
  });

  it('notes an activation that ends elsewhere than after the next reply', () => {
    expect(read('A -> B', 'activate B', 'deactivate B', 'A -> B').notes).toEqual([
      'An activation ends after the next reply of its participant; other ends are lost.',
    ]);
  });

  it('reads blocks with their branches inside one another', () => {
    const { model, notes } = read(
      'alt yes',
      '  opt',
      '    loop 3 times',
      '      A -> B',
      '    end',
      '  end',
      'else no',
      '  par',
      '  else',
      '  end',
      '  break b',
      '  end',
      '  critical c',
      '  else d',
      '  end',
      'else',
      'end',
    );

    expect(model.messages).toEqual([
      {
        fragment: 'alt',
        label: 'yes',
        messages: [
          {
            fragment: 'opt',
            messages: [
              {
                fragment: 'loop',
                label: '3 times',
                messages: [{ id: 'm1', from: 'A', to: 'B', kind: 'sync' }],
              },
            ],
          },
        ],
        else: [
          {
            label: 'no',
            messages: [
              { fragment: 'par', messages: [], else: [{ messages: [] }] },
              { fragment: 'break', label: 'b', messages: [] },
              {
                fragment: 'critical',
                label: 'c',
                messages: [],
                else: [{ label: 'd', messages: [] }],
              },
            ],
          },
          { messages: [] },
        ],
      },
    ]);
    expect(notes).toEqual([]);
  });

  it('reads notes over participants, and notes left and right as notes on one', () => {
    const { model, notes } = read(
      'participant A',
      'participant B',
      'note over A, B : first\\nsecond',
      'B -> A',
      'note left : l',
      'note right : r',
      'note left of B : lb',
      'ref over B : x',
      'note right of A: ra',
    );

    expect(model.notes).toEqual([
      { on: ['A', 'B'], text: 'first\nsecond' },
      { on: ['A'], after: 'm1', text: 'l' },
      { on: ['B'], after: 'm1', text: 'r' },
      { on: ['B'], after: 'm1', text: 'lb' },
      { on: ['A'], after: 'r1', text: 'ra' },
    ]);
    expect(notes).toEqual(['Notes left or right are read as notes on a participant.']);
  });

  it('reads a reference', () => {
    const { model } = read('ref over A, "B c" : Pay the order');

    expect(model.messages).toEqual([{ id: 'r1', ref: 'Pay the order', over: ['A', 'B c'] }]);
  });

  it('reads boxes with their names and colors, and keeps their participants together', () => {
    const { model, notes } = read(
      'participant A',
      'participant X',
      'box "Our system" #DEECF9',
      '  participant B',
      '  participant A',
      'end box',
      'box Other side #LightBlue',
      '  participant C',
      'end box',
      'box #abc',
      '  participant D',
      'end box',
    );

    // A was named before its box and follows the others of it.
    expect(model.participants.map((p) => p.name)).toEqual(['X', 'B', 'A', 'C', 'D']);
    expect(model.groups).toEqual([
      { id: 'Our system', name: 'Our system', color: '#DEECF9', participants: ['B', 'A'] },
      { id: 'Other side', name: 'Other side', color: '#add8e6', participants: ['C'] },
      { id: 'Group', name: 'Group', color: '#aabbcc', participants: ['D'] },
    ]);
    expect(notes).toEqual(['Boxes without a name are called "Group".']);
  });

  it('notes boxes without participants and colors that it cannot keep', () => {
    const { model, notes } = read('box "a" #red/blue', 'end box', 'box b #transparent', 'end box');

    expect(model.groups).toBeUndefined();
    expect(notes).toEqual([
      'Boxes without participants are left out.',
      'Colors of boxes that are not a name or a hexadecimal value are left out.',
    ]);
  });

  it.each([
    [['autonumber', 'A -> B'], true, 0],
    [['autonumber 1 1', 'A -> B'], true, 0],
    [['autonumber 10 5', 'A -> B'], true, 1],
    [['A -> B', 'autonumber'], true, 1],
    [['autonumber', 'A -> B', 'autonumber stop'], true, 1],
    [['autonumber stop'], undefined, 0],
  ])('reads %j', (lines, numbered, count) => {
    const { model, notes } = read(...lines);

    expect(model.numbered).toBe(numbered);
    expect(notes).toHaveLength(count);
  });

  it('reads the title', () => {
    expect(read('title How <U+0022>it<U+0022> works').model.name).toBe('How "it" works');
  });

  it('reads an empty diagram', () => {
    expect(read().model).toEqual(sequenceDiagramKind.create('shop'));
  });

  it('reads the golden file of everything the writer knows without a notice', () => {
    const { model, notes } = readSequenceDiagramPlantUml(everything);

    expect(notes).toEqual([]);
    expect(model.participants.map((p) => p.kind)).toEqual([
      'actor',
      'participant',
      'boundary',
      'control',
      'entity',
      'database',
    ]);
    expect(renderSequenceDiagramPlantUml(model)).toBe(
      everything
        .split('\n')
        .filter((line) => !line.trimStart().startsWith("'"))
        .join('\n'),
    );
  });

  it.each([
    ['', 1, 1],
    ['@startuml\nnonsense\n@enduml', 2, 1],
    ['@startuml\nA -> B\n  == x ==\n@enduml', 3, 3],
    ['@startuml\nA ->x B\n@enduml', 2, 7],
    ['@startuml\nA -> B ++\n@enduml', 2, 8],
    ['@startuml\nA -> : x\n@enduml', 2, 6],
    ['@startuml\nloop\n A -> B\n@enduml', 4, 1],
    ['@startuml\nbox\n@enduml', 3, 1],
    ['@startuml\nend\n@enduml', 2, 1],
    ['@startuml\nelse\n@enduml', 2, 1],
    ['@startuml\nbox\nend\n@enduml', 3, 1],
    ['@startuml\nloop\nend box\n@enduml', 3, 1],
    ['@startuml\nbox\nA -> B\nend box\n@enduml', 3, 1],
    ['@startuml\nbox\nloop\nend\nend box\n@enduml', 3, 1],
    ['@startuml\nbox\nactivate A\nend box\n@enduml', 3, 1],
    ['@startuml\nloop\nbox\nend box\nend\n@enduml', 3, 1],
    ['@startuml\nalt #red x\nend\n@enduml', 2, 5],
    ['@startuml\nnote over A\nend note\n@enduml', 2, 12],
    ['@startuml\nnote over A :\n@enduml', 2, 13],
    ['@startuml\nnote left : x\n@enduml', 2, 1],
    ['@startuml\nnote top : x\n@enduml', 2, 6],
    ['@startuml\nref A : x\n@enduml', 2, 5],
    ['@startuml\nparticipant\n@enduml', 2, 12],
    ['@startuml\nparticipant A #red\n@enduml', 2, 15],
    ['@startuml\ntitle\n@enduml', 2, 1],
    ['@startuml\nclass A\n@enduml', 2, 1],
  ])('refuses %j at line %i, column %i', (text, line, column) => {
    const error = thrownBy(text);

    expect(error).toBeInstanceOf(DiagramFormatError);
    expect((error as DiagramFormatError).range).toMatchObject({ line, column });
  });

  it.each([
    ['', 'A -> B'],
    ['A -> B : ', ':'],
    ['box ', '#a'],
    ['note over A', ',A'],
    ['', '"'],
  ])('reads a long line of %j and %j in linear time', (start, piece) => {
    const before = Date.now();
    const error = thrownBy(diagram(`${start}${piece.repeat(100_000)}`));
    expect(Date.now() - before).toBeLessThan(5000);
    expect([undefined, DiagramFormatError]).toContain((error as object | undefined)?.constructor);
  });

  it.each([
    ['a message', 'A -> B'],
    ['a reference', 'ref over A : x'],
    ['a branch', 'alt\nelse'],
  ])('nests blocks around %s only as deep as a file can be', (_, inner) => {
    const nested = (count: number) =>
      diagram(...Array<string>(count).fill('loop'), inner, ...Array<string>(count).fill('end'));
    const text = (count: number) =>
      inner.startsWith('alt') ? nested(count).replace('\nelse\n', '\nelse\nend\n') : nested(count);
    const deepest = Array.from({ length: YAML_LIMITS.maxDepth }, (_, i) => i)
      .filter((count) => thrownBy(text(count)) === undefined)
      .at(-1)!;

    const { model } = readSequenceDiagramPlantUml(text(deepest));

    expect(parseSequenceDiagram(serializeSequenceDiagram(model))).toEqual(model);
    expect(thrownBy(text(deepest + 1))).toMatchObject({ message: 'Blocks are nested too deeply' });
  });
});

describe('the PlantUML importer of sequence diagrams', () => {
  const importer = sequenceDiagramKind.importers!.find(({ id }) => id === 'plantuml')!;
  const accepts = (content: string) => importer.accepts?.([{ name: 'a.puml', content }]);

  it('takes *.puml files with a sequence diagram, and leaves class diagrams', () => {
    expect(importer.filePatterns).toEqual(['*.puml', '*.plantuml']);
    expect(accepts(diagram('A -> B'))).toBe(true);
    expect(accepts(diagram('class A', 'A -> B'))).toBe(false);
    expect(accepts(diagram('component A'))).toBe(false);
    expect(accepts('A -> B')).toBe(false);
  });

  it.each(['loop o- retry', 'alt *.txt', 'opt x --o', 'else o- y'])(
    'does not take the label of "%s" for a relation of classes',
    (label) => {
      const block = label.startsWith('else') ? ['alt', label] : [label];
      expect(accepts(diagram('A -> B', ...block, 'end'))).toBe(true);
    },
  );

  it('takes a class that is called like a block for a class', () => {
    expect(accepts(diagram('loop o-- B'))).toBe(false);
    expect(accepts(diagram('box <|-- B', 'A -> B'))).toBe(false);
  });

  it('names the diagram after the file', async () => {
    const { model } = await importer.import([{ name: 'a.b.puml', content: diagram('A -> B') }]);

    expect((model as SequenceDiagram).name).toBe('a.b');
  });

  it('is no part of the kind of the viewer', () => {
    expect(sequenceDiagramViewKind.importers).toBeUndefined();
  });
});
