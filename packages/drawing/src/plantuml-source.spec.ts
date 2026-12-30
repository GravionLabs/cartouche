import { DiagramFormatError } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';
import { decodePlantUml, plantUmlDiagram, plantUmlTitle } from './plantuml-source';

const bodyOf = (text: string) =>
  plantUmlDiagram(text)
    .body.filter((cursor) => !cursor.done())
    .map((cursor) => cursor.text);

function errorOf(text: string): [string, number?, number?] {
  try {
    plantUmlDiagram(text);
  } catch (error) {
    if (!(error instanceof DiagramFormatError)) throw error;
    return [error.message, error.range?.line, error.range?.column];
  }
  return ['no error'];
}

describe('plantUmlDiagram', () => {
  it('gives the type and the lines between the marks, whatever ends the lines', () => {
    const diagram = plantUmlDiagram(
      "\ufeff\r\n' about\r\n@startuml name\r\nA\rB\n@enduml\n\n' end\n",
    );

    expect(diagram.type).toBe('uml');
    expect(diagram.body.map(({ text, line }) => [line, text])).toEqual([
      [4, 'A'],
      [5, 'B'],
    ]);
  });

  it('takes comments out, keeping the columns', () => {
    const text = [
      '@startuml',
      "  ' a line",
      "A /' within '/ B",
      "C /' over",
      'lines @enduml',
      "'/ D",
      `E "/' text" F`,
      "G ' no comment",
      '@enduml',
    ].join('\n');

    expect(bodyOf(text)).toEqual([
      'A              B',
      'C        ',
      '   D',
      `E "/' text" F`,
      "G ' no comment",
    ]);
  });

  it.each([
    ['', 'A PlantUML text starts with "@startuml"', 1, 1],
    ['class A\n', 'A PlantUML text starts with "@startuml"', 1, 1],
    ['@startuml\nA\n', 'The "@enduml" is missing', 3, 1],
    ['@startuml\n@enduml\n@startuml\n@enduml', 'more than one diagram', 3, 1],
    ['@startuml\n@startuml\n@enduml', 'more than one diagram', 2, 1],
    ['@startuml\n@enduml\n  A', 'Nothing is expected after "@enduml"', 3, 3],
    ['@startuml\n@enduml x', 'Unexpected text', 2, 9],
    ["@startuml\n  /' open\n@enduml", 'The "\'/" is missing', 2, 3],
  ])('refuses %j at its position', (text, message, line, column) => {
    const [found, ...position] = errorOf(text);

    expect(found).toContain(message);
    expect(position).toEqual([line, column]);
  });
});

describe('decodePlantUml', () => {
  it('turns codes back into characters and keeps one for a space', () => {
    expect(decodePlantUml('  a<U+003C>b<U+003E> <U+00A0> ')).toBe('a<b> \u00a0');
  });

  it('leaves what is no code of a character as it is', () => {
    expect(decodePlantUml('<U+FFFFFF> <U+12> <b>')).toBe('<U+FFFFFF> <U+12> <b>');
  });
});

describe('plantUmlTitle', () => {
  it.each([
    ['Shop', 'Shop'],
    ['€<U+00A0>', '€'],
    ['A<U+00A0>', 'A\u00a0'],
    ['<U+00A0>', '\u00a0'],
  ])('reads %j', (raw, name) => {
    expect(plantUmlTitle(raw)).toBe(name);
  });
});
