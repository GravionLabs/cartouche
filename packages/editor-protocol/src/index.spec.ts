import { parseEditorMessage, parseHostMessage, PROTOCOL_VERSION } from './index';

const v = PROTOCOL_VERSION;

const fromEditor = [
  { v, type: 'read', id: 'a' },
  { v, type: 'edit', id: 'a', text: 't', version: 3 },
  {
    v,
    type: 'confirm',
    id: 'a',
    question: { title: 'T', message: 'M', answers: [{ id: 'yes', label: 'Yes' }] },
  },
  { v, type: 'copy', id: 'a', text: 't' },
  { v, type: 'open-linked', id: 'a', path: '../b.uml.yaml' },
];

const fromHost = [
  { v, type: 'document', id: 'a', text: 't', version: 1 },
  { v, type: 'failed', id: 'a', code: 'changed-on-disk', message: 'm' },
  { v, type: 'answer', id: 'a', answer: 'yes' },
  { v, type: 'answer', id: 'a', answer: null },
  { v, type: 'failed', id: 'a', code: 'not-found', message: 'm' },
  { v, type: 'copied', id: 'a' },
  { v, type: 'opened', id: 'a' },
  { v, type: 'document', id: 'a', text: 't', version: 1, file: 'a.uml.yaml' },
  { v, type: 'changed', text: 't', version: 2 },
  { v, type: 'changed', text: 't', version: 2, file: 'a.uml.yaml' },
];

const nonsense = [undefined, null, 1, 'read', [], {}, { v }, { v, type: 'other', id: 'a' }];

describe('parseEditorMessage', () => {
  it.each(fromEditor)('takes $type', (message) => {
    expect(parseEditorMessage(message)).toEqual(message);
  });

  it.each(nonsense)('ignores %o', (data) => {
    expect(parseEditorMessage(data)).toBeNull();
  });

  it.each([
    { v: 2, type: 'read', id: 'a' },
    { type: 'read', id: 'a' },
    { v, type: 'read' },
    { v, type: 'read', id: 1 },
    { v, type: 'edit', id: 'a', text: 't' },
    { v, type: 'edit', id: 'a', text: 't', version: -1 },
    { v, type: 'edit', id: 'a', text: 't', version: 1.5 },
    { v, type: 'edit', id: 'a', text: 't', version: '1' },
    { v, type: 'edit', id: 'a', version: 1 },
    { v, type: 'confirm', id: 'a', question: { title: 'T', message: 'M' } },
    { v, type: 'confirm', id: 'a', question: { title: 'T', message: 'M', answers: [{ id: 'x' }] } },
    { v, type: 'copy', id: 'a' },
    { v, type: 'open-linked', id: 'a' },
    { v, type: 'open-linked', id: 'a', path: ['b.uml.yaml'] },
    { v, type: 'open-linked', path: 'b.uml.yaml' },
  ])('ignores the broken %o', (data) => {
    expect(parseEditorMessage(data)).toBeNull();
  });

  it('keeps only what the protocol says', () => {
    expect(parseEditorMessage({ v, type: 'read', id: 'a', extra: true })).toEqual({
      v,
      type: 'read',
      id: 'a',
    });
  });
});

describe('parseHostMessage', () => {
  it.each(fromHost)('takes $type', (message) => {
    expect(parseHostMessage(message)).toEqual(message);
  });

  it.each(nonsense)('ignores %o', (data) => {
    expect(parseHostMessage(data)).toBeNull();
  });

  it.each([
    { v: 2, type: 'changed', text: 't', version: 1 },
    { v, type: 'changed', text: 't' },
    { v, type: 'changed', version: 1 },
    { v, type: 'document', text: 't', version: 1 },
    { v, type: 'document', id: 'a', text: 1, version: 1 },
    { v, type: 'failed', id: 'a', code: 'gone', message: 'm' },
    { v, type: 'failed', id: 'a', code: 'other' },
    { v, type: 'answer', id: 'a' },
  ])('ignores the broken %o', (data) => {
    expect(parseHostMessage(data)).toBeNull();
  });
});

describe('readOnly', () => {
  const messages = [
    { v, type: 'document', id: 'a', text: 't', version: 1 },
    { v, type: 'changed', text: 't', version: 2 },
  ];

  it.each(messages)('is kept with $type, and only as true', (message) => {
    const readOnly = { ...message, readOnly: true };
    expect(parseHostMessage(readOnly)).toEqual(readOnly);
    expect(parseHostMessage({ ...message, readOnly: 'yes' })).toStrictEqual(message);
  });
});

describe('draft', () => {
  it('is read with a text or without, and needs a version', () => {
    for (const text of ['a', null]) {
      const message = { v: PROTOCOL_VERSION, type: 'draft', text, version: 1 };
      expect(parseEditorMessage(message)).toEqual(message);
    }
    expect(parseEditorMessage({ v: PROTOCOL_VERSION, type: 'draft', text: 'a' })).toBeNull();
  });
});
