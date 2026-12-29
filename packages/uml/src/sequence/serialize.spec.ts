import { describe, expect, it } from 'vitest';
import {
  type SequenceDiagram,
  parseSequenceDiagram,
  sequenceDiagramKind,
  serializeSequenceDiagram,
} from '@gravionlabs/cartouche-uml';
import sample from '../../../../docs/examples/place-order.uml.yaml?raw';

describe('serializeSequenceDiagram', () => {
  it('writes the sample back byte for byte', () => {
    expect(serializeSequenceDiagram(parseSequenceDiagram(sample))).toBe(sample);
  });

  it('writes a new diagram with the head only', () => {
    expect(serializeSequenceDiagram(sequenceDiagramKind.create('New'))).toBe(
      'kind: sequence-diagram\nversion: 1\nname: New\n',
    );
  });

  it('orders the keys, whatever the order in the model', () => {
    const diagram: SequenceDiagram = {
      notes: [{ text: 't', after: 'm', on: ['a'] }],
      messages: [
        {
          else: [{ messages: [], label: 'no' }],
          messages: [{ activate: true, kind: 'sync', text: 'x', to: 'a', from: 'a', id: 'm' }],
          label: 'yes',
          fragment: 'alt',
        },
      ],
      participants: [{ kind: 'actor', name: 'A', id: 'a' }],
      name: 'A',
      version: 1,
      kind: 'sequence-diagram',
    };
    expect(serializeSequenceDiagram(diagram)).toBe(
      'kind: sequence-diagram\nversion: 1\nname: A\n' +
        'participants:\n  - id: a\n    name: A\n    kind: actor\n' +
        'messages:\n  - fragment: alt\n    label: yes\n    messages:\n' +
        '      - id: m\n        from: a\n        to: a\n        text: x\n        kind: sync\n' +
        '        activate: true\n    else:\n      - label: no\n' +
        'notes:\n  - on: a\n    after: m\n    text: t\n',
    );
  });

  it('leaves out what is empty or the default, and keeps an empty branch', () => {
    const diagram: SequenceDiagram = {
      ...sequenceDiagramKind.create('A'),
      description: '',
      notes: [],
      messages: [
        { id: 'm', from: 'a', to: 'a', kind: 'reply', text: '', activate: false },
        { fragment: 'alt', messages: [], else: [{ messages: [] }] },
        { fragment: 'opt', messages: [], else: [] },
      ],
    };
    const written = serializeSequenceDiagram(diagram);
    expect(written).not.toMatch(/description|notes|text|activate|participants/);
    expect(parseSequenceDiagram(written).messages).toStrictEqual([
      { id: 'm', from: 'a', to: 'a', kind: 'reply' },
      { fragment: 'alt', messages: [], else: [{ messages: [] }] },
      { fragment: 'opt', messages: [] },
    ]);
    expect(serializeSequenceDiagram(parseSequenceDiagram(written))).toBe(written);
  });

  it('reads and writes a critical, its options under `else`', () => {
    const written =
      'kind: sequence-diagram\nversion: 1\nname: A\nmessages:\n' +
      '  - fragment: critical\n    label: connect\n    else:\n      - label: timeout\n';
    const read = parseSequenceDiagram(written);
    expect(read.messages).toStrictEqual([
      {
        fragment: 'critical',
        label: 'connect',
        messages: [],
        else: [{ label: 'timeout', messages: [] }],
      },
    ]);
    expect(serializeSequenceDiagram(read)).toBe(written);
  });

  it.each(['true', 'a: b', '# comment', ' spaced ', 'two\nlines', ' \n', 'é 😀'])(
    'keeps the text %j',
    (text) => {
      const diagram: SequenceDiagram = {
        ...sequenceDiagramKind.create(text),
        description: text,
        participants: [{ id: text, name: text, kind: 'entity' }],
        messages: [
          {
            fragment: 'loop',
            label: text,
            messages: [{ id: `${text}m`, from: text, to: text, text, kind: 'async' }],
          },
        ],
        notes: [{ on: [text], after: text, text }],
      };
      const written = serializeSequenceDiagram(diagram);
      expect(parseSequenceDiagram(written)).toStrictEqual(diagram);
      expect(serializeSequenceDiagram(parseSequenceDiagram(written))).toBe(written);
    },
  );
});
