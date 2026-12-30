import { describe, expect, it } from 'vitest';
import { readClassDiagramPlantUml } from './class/plantuml-read';
import { plantUmlKind } from './plantuml-kind';

/** The golden files of the PlantUML writers of every kind, of this package and of the others. */
const files = import.meta.glob('../../*/src/**/__snapshots__/*.puml', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const golden = Object.keys(files);
const content = (path: string) => files[path]!;

const diagram = (...lines: string[]) => ['@startuml', ...lines, '@enduml'].join('\n');

describe('plantUmlKind', () => {
  it('has golden files of every kind to read', () => {
    expect(golden.length).toBeGreaterThanOrEqual(22);
  });

  it.each(golden)('tells the kind of %s', (path) => {
    const expected = path.includes('/class/')
      ? 'class'
      : path.includes('/sequence/')
        ? 'sequence'
        : 'other';

    expect(plantUmlKind(content(path)).kind).toBe(expected);
  });

  it.each(golden.filter((path) => !path.includes('/class/')))(
    'does not let %s be read as a class diagram, and names the line that says so',
    (path) => {
      const { line } = plantUmlKind(content(path));

      expect(() => readClassDiagramPlantUml(content(path))).toThrow(
        expect.objectContaining({
          message: `This is not a class diagram, and of PlantUML only class and sequence diagrams are read; "${line?.text}" says so`,
          range: expect.objectContaining({ line: line?.number }),
        }),
      );
    },
  );

  it.each([
    ['class', ['A -- B', 'class A']],
    ['class', ['A <|-- B']],
    ['class', ['A o-- B']],
    ['class', ['A --* B']],
    ['class', ['A "1" *-- "2" B']],
    ['class', ['class state', 'state --> state']],
    ['class', ['class A {', '  state : string', '  [*] x', '}']],
    ['class', ['note left of A', '  usecase', 'end note', 'class A']],
    ['class', ['skinparam class {', '  node x', '}', '<style>', 'object', '</style>', 'class A']],
    [
      'class',
      [
        'skinparam {',
        'class {',
        'BackgroundColor white',
        '}',
        'component {',
        'BackgroundColor red',
        '}',
        '}',
        'class A',
      ],
    ],
    [
      'sequence',
      [
        'skinparam {',
        'sequence {',
        'ArrowColor red',
        '}',
        'class {',
        'BackgroundColor red',
        '}',
        '}',
        'A -> B : hi',
      ],
    ],
    ['class', ['class A', "/' component X '/", "' node Y"]],
    ['sequence', ['A --> B']],
    ['sequence', ['A -> B : c -|> d']],
    ['sequence', ['participant A']],
    ['sequence', ['entity A']],
    ['sequence', ['autonumber']],
    ['sequence', ['ref over A : x']],
    ['sequence', ['note over A : x']],
    ['other', ['class A', 'component B']],
    ['other', ['[Web] --> [Db]']],
    ['other', ['(Order) --> (Pay)']],
    ['other', [':Customer: --> (Order)']],
    ['other', ['start', ':work;', 'stop']],
    ['other', ['[*] --> A']],
    ['other', ['entity A {', '}']],
    ['other', ['object o']],
    ['other', ['artifact a']],
    ['unknown', ['A -- B']],
    ['unknown', ['A ..> B']],
    ['unknown', ['package P {', '}']],
    ['unknown', ['title Components']],
    ['unknown', ['title o-ring']],
    ['class', ['title --|> A']],
    ['class', ['A -left-> B']],
    ['class', ['A .u.> B']],
    ['class', ['A -[#red]down- B']],
    ['sequence', ['A -[#red]-> B']],
    ['class', ['A::id --> B::id']],
    ['class', ['A +-- B']],
    ['class', ['A ^-- B']],
    ['class', ['state -left-> B']],
    ['class', ['(A, B) .. C', 'class C']],
    ['unknown', ['(A, B) .. C']],
    ['other', ['(Order) .. (Pay)']],
    ['sequence', ['A->B--++: hi']],
    ['sequence', ['A -> B --++ [[http://a.b]] : hi']],
    ['sequence', ['A -> B --++ [[http://a.b]]']],
    ['sequence', ['A -> B --++ #gold [[http://a.b]] : hi']],
    ['sequence', ['A -> B --++ #gold [[http://a.b]]']],
    ['sequence', ['A -> B ++-- [[http://a.b]] : hi']],
    ['sequence', ['A->o--[[http://a.b]]: hi']],
    ['sequence', ['A->o--[[http://a.b]]']],
    ['sequence', ['A -> B [[a::b-left-c]] : hi']],
    ['sequence', ['"a[[b" -> "c]]d" : hi']],
    ['sequence', ['A -> B : X::run()']],
    ['class', ['A --> B::id : X::run()']],
    ['class', ['"a:b"::id --> B']],
    ['class', ['A <|-- B [[http://a.b]] : hi']],
    ['class', ['A::id --> B::id [[http://a.b]]']],
    ['class', ['A <|-- B--++']],
    ['class', ['A <|--++']],
    ['sequence', ['my-left-arm -> B']],
    ['class', ['-class A']],
    ['class', ['struct A']],
    ['class', ['note left of A::id', 'a component', 'end note', 'class A']],
    ['class', ['note left of A #back:red', 'a component', 'end note', 'class A']],
    ['class', ['legend right', 'component x', 'end legend', 'class A']],
    ['class', ['header', 'node x', 'endheader', 'class A']],
    ['class', ['together {', 'class A', '}']],
    ['unknown', []],
  ])('is %s for %j', (kind, lines) => {
    expect(plantUmlKind(diagram(...lines)).kind).toBe(kind);
  });

  it('names the first line of the kind', () => {
    expect(plantUmlKind(diagram('title X', '  A -> B', 'B -> A')).line).toEqual({
      number: 3,
      text: 'A -> B',
    });
  });

  it('reads a long color of a note in no time', () => {
    const color = `#:${'!:'.repeat(5000)};;`;

    expect(plantUmlKind(diagram(`note left of A ${color}`, 'class A')).kind).toBe('class');
  }, 1000);

  it('is other for another frame and unknown without one', () => {
    expect(plantUmlKind('@startmindmap\n* a\n@endmindmap').kind).toBe('other');
    expect(plantUmlKind('class A').kind).toBe('unknown');
  });
});
