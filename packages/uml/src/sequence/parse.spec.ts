import { describe, expect, it } from 'vitest';
import {
  DiagramFormatError,
  DiagramVersionError,
  createKindRegistry,
  openDocument,
  readDocumentKind,
} from '@gravionlabs/cartouche-format';
import {
  classDiagramKind,
  isFragment,
  parseSequenceDiagram,
  sequenceDiagramKind,
} from '@gravionlabs/cartouche-uml';
import sample from '../../../../docs/examples/place-order.uml.yaml?raw';

const HEAD = 'kind: sequence-diagram\nversion: 1\nname: A\n';
const MESSAGE = '{id: m, from: a, to: b, kind: sync}';

/** The error of a text that must be refused. */
function refusal(text: string): DiagramFormatError {
  let error: unknown;
  try {
    parseSequenceDiagram(text);
  } catch (e) {
    error = e;
  }
  expect(error).toBeInstanceOf(DiagramFormatError);
  return error as DiagramFormatError;
}

describe('parseSequenceDiagram', () => {
  it('reads the sample', () => {
    const diagram = parseSequenceDiagram(sample);
    expect(diagram.name).toBe('Place order');
    expect(diagram.participants).toHaveLength(6);
    expect(new Set(diagram.participants.map(({ kind }) => kind)).size).toBe(6);
    expect(diagram.messages.filter(isFragment).map(({ fragment }) => fragment)).toEqual([
      'loop',
      'alt',
    ]);
    expect(diagram.messages[6]).toMatchObject({ else: [{ label: 'payment refused' }] });
    expect(diagram.notes).toHaveLength(2);
  });

  it('gives a minimal document empty lists and no other fields', () => {
    expect(parseSequenceDiagram(HEAD)).toStrictEqual({
      kind: 'sequence-diagram',
      version: 1,
      name: 'A',
      participants: [],
      messages: [],
    });
  });

  it('leaves out what is empty or the default', () => {
    const diagram = parseSequenceDiagram(
      `$schema: x\n${HEAD}description: ''\nnotes: []\nmessages:\n` +
        '  - {id: m, from: a, to: b, kind: sync, text: "", activate: false}\n' +
        "  - {fragment: opt, label: '', else: []}\n",
    );
    expect(diagram).not.toHaveProperty('description');
    expect(diagram).not.toHaveProperty('notes');
    expect(diagram.messages).toStrictEqual([
      { id: 'm', from: 'a', to: 'b', kind: 'sync' },
      { fragment: 'opt', messages: [] },
    ]);
  });

  it('opens dangling references, which validation reports', () => {
    const diagram = parseSequenceDiagram(
      `${HEAD}messages: [${MESSAGE}]\nnotes: [{on: gone, after: lost, text: t}]\n`,
    );
    expect(diagram.messages[0]).toMatchObject({ from: 'a', to: 'b' });
    expect(diagram.notes![0]).toMatchObject({ on: 'gone', after: 'lost' });
  });

  it.each<[string, string, (string | number)[], RegExp]>([
    ['another kind', 'kind: class-diagram\nversion: 1\nname: A', ['kind'], /sequence-diagram/],
    ['version 0', 'kind: sequence-diagram\nversion: 0\nname: A', ['version'], /must be 1/],
    ['no name', 'kind: sequence-diagram\nversion: 1', ['name'], /name must be a text/],
    ['a coordinate', `${HEAD}position: {x: 0, y: 0}`, ['position'], /not a known field/],
    [
      'a coordinate of a participant',
      `${HEAD}participants: [{id: a, name: A, kind: actor, position: {x: 0, y: 0}}]`,
      ['participants', 0, 'position'],
      /participants\[0\]\.position is not a known field/,
    ],
    [
      'a participant without kind',
      `${HEAD}participants: [{id: a, name: A}]`,
      ['participants', 0, 'kind'],
      /must be one of actor/,
    ],
    [
      'a message that is none',
      `${HEAD}messages: [x]`,
      ['messages', 0],
      /messages\[0\] must be a mapping/,
    ],
    [
      'an unknown kind of message',
      `${HEAD}messages: [{id: m, from: a, to: b, kind: call}]`,
      ['messages', 0, 'kind'],
      /must be one of sync/,
    ],
    [
      'a text as activate',
      `${HEAD}messages: [{id: m, from: a, to: b, kind: sync, activate: yes}]`,
      ['messages', 0, 'activate'],
      /true or false/,
    ],
    [
      'an unknown kind of fragment',
      `${HEAD}messages: [{fragment: critical}]`,
      ['messages', 0, 'fragment'],
      /must be one of alt/,
    ],
    [
      'a fragment with an id',
      `${HEAD}messages: [{fragment: opt, id: f}]`,
      ['messages', 0, 'id'],
      /not a known field/,
    ],
    [
      'an unknown field in a nested branch',
      `${HEAD}messages: [{fragment: alt, else: [{messages: [{id: m, colour: red}]}]}]`,
      ['messages', 0, 'else', 0, 'messages', 0, 'colour'],
      /messages\[0\]\.else\[0\]\.messages\[0\]\.colour is not a known field/,
    ],
    [
      'an unknown field of a branch',
      `${HEAD}messages: [{fragment: alt, else: [{when: x}]}]`,
      ['messages', 0, 'else', 0, 'when'],
      /not a known field/,
    ],
    ['a note without text', `${HEAD}notes: [{on: a}]`, ['notes', 0, 'text'], /not empty/],
    [
      'a note with an id',
      `${HEAD}notes: [{id: n, on: a, text: t}]`,
      ['notes', 0, 'id'],
      /not a known field/,
    ],
    [
      'a message with the id of a participant',
      `${HEAD}participants: [{id: m, name: A, kind: actor}]\nmessages: [${MESSAGE}]`,
      ['messages', 0, 'id'],
      /"m" is already the id of participants\[0\]/,
    ],
    [
      'an id used twice across branches',
      `${HEAD}messages: [{fragment: alt, messages: [${MESSAGE}], else: [{messages: [${MESSAGE}]}]}]`,
      ['messages', 0, 'else', 0, 'messages', 0, 'id'],
      /already the id of messages\[0\]\.messages\[0\]/,
    ],
  ])('refuses %s and names the path', (_what, text, path, message) => {
    const error = refusal(text);
    expect(error.path).toEqual(path);
    expect(error.message).toMatch(message);
  });

  it('asks for a newer Cartouche, whatever else the file holds', () => {
    const error = refusal('kind: sequence-diagram\nversion: 2\nname: A\nnew: field\n');
    expect(error).toBeInstanceOf(DiagramVersionError);
    expect(error.message).toMatch(/sequence diagram has format version 2.*Update Cartouche/);
  });
});

describe('the registered kind', () => {
  const registry = createKindRegistry([classDiagramKind, sequenceDiagramKind]);
  const model = parseSequenceDiagram(sample);

  it('opens a document by its field "kind"', () => {
    expect(readDocumentKind(sample, registry)).toBe('sequence-diagram');
    expect(openDocument(sample, registry).model).toEqual(model);
  });

  it('finds nothing to report yet and cannot lay out or draw', () => {
    expect(sequenceDiagramKind.validate(model)).toEqual([]);
    expect(() => sequenceDiagramKind.layout(model)).toThrow(/does not exist yet/);
    expect(() => sequenceDiagramKind.svg(model, {})).toThrow(/cannot be drawn yet/);
  });

  it.each<[string, (string | number)[]]>([
    ['customer', ['participants', 0]],
    ['submit', ['messages', 0]],
    ['@messages[3]', ['messages', 3]],
    ['add-line', ['messages', 3, 'messages', 0]],
    ['@messages[6].messages[1]', ['messages', 6, 'messages', 1]],
    ['discard', ['messages', 6, 'else', 0, 'messages', 0]],
    ['@notes[1]', ['notes', 1]],
  ])('names %s by id and by path', (id, path) => {
    expect(sequenceDiagramKind.pathOf(model, id)).toEqual(path);
    expect(sequenceDiagramKind.elementAt(model, path)).toBe(id);
  });

  it('gives the innermost element of a path', () => {
    const elementAt = (diagram: typeof model, path: (string | number)[]) =>
      sequenceDiagramKind.elementAt(diagram, path);
    expect(elementAt(model, ['messages', 3, 'label'])).toBe('@messages[3]');
    expect(elementAt(model, ['messages', 6, 'else', 0, 'label'])).toBe('@messages[6]');
    expect(elementAt(model, ['messages', 6, 'else', 0, 'messages', 0, 'to'])).toBe('discard');
    expect(elementAt(model, ['messages'])).toBeUndefined();
    expect(elementAt(model, ['messages', 99])).toBeUndefined();
    expect(elementAt(model, ['name'])).toBeUndefined();
    expect(sequenceDiagramKind.pathOf(model, 'gone')).toBeUndefined();
  });

  it('keeps the names of fragments and notes apart from the ids of the file', () => {
    const tricky = parseSequenceDiagram(
      `${HEAD}participants: [{id: '@notes[0]', name: A, kind: actor}]\n` +
        "messages:\n  - fragment: opt\n  - {id: '@messages[0]', from: a, to: a, kind: sync}\n" +
        "  - {id: '@@messages[0]', from: a, to: a, kind: sync}\n" +
        'notes: [{on: a, text: t}]\n',
    );
    expect(sequenceDiagramKind.pathOf(tricky, '@@@messages[0]')).toEqual(['messages', 0]);
    expect(sequenceDiagramKind.pathOf(tricky, '@messages[0]')).toEqual(['messages', 1]);
    expect(sequenceDiagramKind.pathOf(tricky, '@@notes[0]')).toEqual(['notes', 0]);
  });
});
