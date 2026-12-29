import {
  diffSequenceDiagrams,
  layoutSequenceDiagram,
  messageNumbers,
  numberedText,
  parseSequenceDiagram,
  readSequenceDiagramMermaid,
  renderSequenceDiagramDiffSvg,
  renderSequenceDiagramMarkdown,
  renderSequenceDiagramMermaid,
  renderSequenceDiagramPlantUml,
  renderSequenceDiagramSvg,
  serializeSequenceDiagram,
  setSequenceNumbered,
  copySequenceElements,
  textSize,
} from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';

const text = (extra: string) => `kind: sequence-diagram
version: 1
name: Shop
${extra}participants:
  - id: a
    name: A
    kind: participant
  - id: b
    name: B
    kind: participant
messages:
  - id: first
    from: a
    to: b
    text: ask
    kind: sync
  - id: pay
    ref: Pay
    over:
      - a
  - fragment: alt
    messages:
      - id: yes
        from: b
        to: a
        text: yes
        kind: reply
    else:
      - messages:
          - id: no
            from: b
            to: a
            kind: reply
  - id: last
    from: a
    to: a
    text: done
    kind: sync
notes:
  - on: a
    after: pay
    text: after the reference
  - on: a
    after: yes
    text: after yes
`;
const plain = parseSequenceDiagram(text(''));
const numbered = parseSequenceDiagram(text('numbered: true\n'));

const drawnTexts = (svg: string) => [...svg.matchAll(/>([^<>]+)</g)].map((match) => match[1]);

describe('the numbers of messages', () => {
  it('count all messages from 1 in their order, also inside fragments, and no reference', () => {
    expect([...messageNumbers(numbered)]).toEqual([
      ['first', 1],
      ['yes', 2],
      ['no', 3],
      ['last', 4],
    ]);
    expect(messageNumbers(plain).size).toBe(0);
  });

  it('stand at the start of the text, alone when there is none', () => {
    expect(numberedText('ask', 1)).toBe('1. ask');
    expect(numberedText('', 3)).toBe('3.');
    expect(numberedText('ask', undefined)).toBe('ask');
  });

  it('are kept in the file and switched in one change', () => {
    expect(numbered.numbered).toBe(true);
    expect(serializeSequenceDiagram(numbered)).toBe(text('numbered: true\n'));
    expect(parseSequenceDiagram(text('numbered: false\n'))).toEqual(plain);
    expect(setSequenceNumbered(plain, true)).toEqual(numbered);
    expect(setSequenceNumbered(numbered, false)).toEqual(plain);
    expect(setSequenceNumbered(plain, false)).toBe(plain);
    expect(setSequenceNumbered(numbered, true)).toBe(numbered);
    expect(() => parseSequenceDiagram(text('numbered: yes please\n'))).toThrow('true or false');
  });

  it('are drawn, also for a message without text, and not without the field', () => {
    const texts = drawnTexts(renderSequenceDiagramSvg(numbered));
    expect(texts).toEqual(expect.arrayContaining(['1. ask', '2. yes', '3.', '4. done']));
    expect(drawnTexts(renderSequenceDiagramSvg(plain))).toContain('ask');
    expect(renderSequenceDiagramSvg(plain)).not.toContain('1.</');
  });

  it('get room in the layout', () => {
    const long = (on: boolean) => ({
      ...plain,
      ...(on && { numbered: true }),
      messages: [
        { id: 'm', from: 'a', to: 'b', kind: 'sync' as const, text: 'a rather long message text' },
      ],
      notes: [],
    });
    const distance = (on: boolean) => {
      const { lifelines } = layoutSequenceDiagram(long(on));
      return lifelines.get('b')!.x - lifelines.get('a')!.x;
    };
    expect(distance(true) - distance(false)).toBe(textSize('1. ').width);
  });

  it('are the numbers of the new diagram in a comparison, without what was removed', () => {
    const removed = { ...numbered, messages: numbered.messages.slice(1), notes: [] };
    const texts = drawnTexts(renderSequenceDiagramDiffSvg(numbered, removed));
    expect(texts).toEqual(expect.arrayContaining(['ask', '1. yes', '2.', '3. done']));
  });

  it('are reported by a diff as the switch alone', () => {
    expect(diffSequenceDiagrams(plain, numbered).changes).toEqual([
      {
        change: 'changed',
        element: 'diagram',
        name: 'Shop',
        fields: [{ field: 'numbered', old: false, new: true }],
      },
    ]);
  });

  it('stay with a part of the diagram', () => {
    expect(copySequenceElements(numbered, ['first'])?.numbered).toBe(true);
    expect(copySequenceElements(plain, ['first'])).not.toHaveProperty('numbered');
  });

  it('are written to Markdown in the column of numbers', () => {
    const page = renderSequenceDiagramMarkdown(numbered, { baseName: 'shop' });
    expect(page).toContain('| 1 | A | B | ask |');
    expect(page).toContain('|  | A |  | Pay | ref |');
    expect(page).toContain('| 2 | B | A | yes |');
    expect(page).toContain('| A | Pay | after the reference |');
    expect(page).toContain('| A | 2 | after yes |');
  });

  it('are written as autonumber, and only with the field', () => {
    expect(renderSequenceDiagramMermaid(numbered)).toContain('\n  autonumber\n');
    expect(renderSequenceDiagramPlantUml(numbered)).toContain('\nautonumber\n');
    expect(renderSequenceDiagramMermaid(plain)).not.toContain('autonumber');
    expect(renderSequenceDiagramPlantUml(plain)).not.toContain('autonumber');
  });

  const NOTICE =
    'All messages are numbered from 1; a start, step or stop of autonumber is left out.';
  const read = (...lines: string[]) =>
    readSequenceDiagramMermaid(['sequenceDiagram', ...lines].join('\n'));

  it.each([
    [['autonumber', 'A->>B: x'], true, []],
    [['autonumber 1 1', 'A->>B: x'], true, []],
    [['autonumber 10', 'A->>B: x'], true, [NOTICE]],
    [['autonumber 1 5', 'A->>B: x'], true, [NOTICE]],
    [['A->>B: x', 'autonumber', 'A->>B: y'], true, [NOTICE]],
    [['autonumber', 'A->>B: x', 'autonumber off'], true, [NOTICE]],
    [['autonumber off', 'A->>B: x'], undefined, []],
    [['A->>B: x'], undefined, []],
  ])('are read from Mermaid %j', (lines, on, notes) => {
    const result = read(...lines);
    expect(result.model.numbered).toBe(on);
    expect(result.notes).toEqual(notes);
  });
});
