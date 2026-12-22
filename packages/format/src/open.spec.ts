import { describe, expect, it, vi } from 'vitest';
import {
  DiagramFormatError,
  createKindRegistry,
  openDocument,
  readDocumentKind,
} from '@gravionlabs/cartouche-format';
import { noteKind } from './testing-kind';

/** A claim in the style of a format without the field: a version and these entries. */
const claimsSteps = (document: unknown) => Object.hasOwn(document as object, 'steps');

const note = noteKind('note');
const steps = noteKind('steps', claimsSteps);
const registry = createKindRegistry([note, steps]);

function refusal(text: string, kinds = registry): DiagramFormatError {
  let error: unknown;
  try {
    readDocumentKind(text, kinds);
  } catch (e) {
    error = e;
  }
  expect(error).toBeInstanceOf(DiagramFormatError);
  return error as DiagramFormatError;
}

describe('readDocumentKind', () => {
  it('returns the field, wherever it stands', () => {
    expect(readDocumentKind('kind: note\nversion: 1\n', registry)).toBe('note');
    expect(readDocumentKind('{ "name": "a", "kind": "steps" }', registry)).toBe('steps');
  });

  it('builds no model', () => {
    const parse = vi.fn<(text: string) => never>();
    readDocumentKind('kind: note\n', createKindRegistry([{ ...note, parse }]));
    expect(parse).not.toHaveBeenCalled();
  });

  it('names an unknown kind and the known ones', () => {
    const error = refusal('kind: saga\n');
    expect(error.message).toBe('Unknown kind "saga". Known kinds: note, steps.');
    expect(error.path).toEqual(['kind']);
  });

  it('does not ask for claims when the field is there', () => {
    expect(refusal('kind: saga\nsteps: []\n').message).toMatch(/Unknown kind "saga"/);
  });

  it.each(['kind:\n', 'kind: 1\n', 'kind: [note]\n'])('refuses the field of %j', (text) => {
    const error = refusal(text);
    expect(error.message).toBe('The field "kind" must be text. Known kinds: note, steps.');
    expect(error.path).toEqual(['kind']);
  });

  it('names the missing field and the known kinds', () => {
    expect(refusal('name: a\n').message).toBe(
      'The field "kind" is missing. Known kinds: note, steps.',
    );
  });

  it.each(['', 'note', '- kind: note\n'])('refuses %j, which has no fields', (text) => {
    expect(refusal(text).message).toMatch(/no field "kind"\. Known kinds: note, steps\./);
  });

  it('says when there are no kinds', () => {
    expect(refusal('kind: note\n', createKindRegistry([])).message).toMatch(/Known kinds: none\./);
  });

  it('gives a text without the field to the kind that claims it', () => {
    expect(readDocumentKind('version: 1\nsteps: []\n', registry)).toBe('steps');
  });

  it('never guesses between two claims', () => {
    const kinds = createKindRegistry([note, steps, noteKind('other', claimsSteps)]);
    expect(refusal('steps: []\n', kinds).message).toMatch(
      /more than one kind claims it: steps, other\./,
    );
  });

  it('passes on syntax errors', () => {
    expect(refusal('kind: [\n').message).toMatch(/^Not valid YAML/);
  });
});

describe('openDocument', () => {
  it('returns the model with its kind and the notes', () => {
    const opened = openDocument('kind: note\nname: Order\n', registry);
    expect(opened.kind).toBe(note);
    expect(opened.model).toEqual({ name: 'Order' });
    expect(opened.notes).toEqual(['read by note']);
  });

  it('opens a claimed text with the claiming kind', () => {
    expect(openDocument('name: a\nsteps: []\n', registry).kind).toBe(steps);
  });

  it('refuses an unknown kind', () => {
    expect(() => openDocument('kind: saga\n', registry)).toThrow(DiagramFormatError);
  });

  it('passes on the error of the reader', () => {
    const error = new DiagramFormatError('broken', ['name']);
    const parse = () => {
      throw error;
    };
    const kinds = createKindRegistry([{ ...note, parse }]);
    expect(() => openDocument('kind: note\n', kinds)).toThrow(error);
  });
});
