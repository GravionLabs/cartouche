import type { LinkedFile } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';
import { sequenceLinkedFiles } from './linked-files';
import { parseSequenceDiagram } from './parse';

const ref = (id: string, file?: string): object => ({
  id,
  ref: 'Payment',
  over: ['shop'],
  ...(file !== undefined && { file }),
});

const diagramOf = (...messages: object[]) =>
  parseSequenceDiagram(
    JSON.stringify({
      kind: 'sequence-diagram',
      version: 1,
      name: 'Order',
      participants: [{ id: 'shop', name: 'Shop', kind: 'participant' }],
      messages,
    }),
  );

const nested = diagramOf(ref('first', 'a.uml.yaml'), {
  fragment: 'alt',
  messages: [ref('second', '../b.uml.yaml')],
  else: [{ messages: [ref('third', 'a.uml.yaml')] }],
});

describe('the files that a sequence diagram names', () => {
  it('are those of all references, also inside fragments, each once', () => {
    expect(sequenceLinkedFiles.paths(nested)).toEqual(['a.uml.yaml', '../b.uml.yaml']);
  });

  it('are only relative paths', () => {
    const diagram = diagramOf(ref('none'), ref('root', '/etc/x'), ref('web', 'https://x.test/a'));

    expect(sequenceLinkedFiles.paths(diagram)).toEqual([]);
  });
});

describe('the findings about these files', () => {
  it('stand at each reference that names a missing file', () => {
    const files = new Map<string, LinkedFile>([['a.uml.yaml', { found: false }]]);

    expect(sequenceLinkedFiles.findings(nested, files)).toEqual([
      {
        severity: 'warning',
        code: 'file-not-found',
        message: 'The file "a.uml.yaml" of the reference "first" does not exist',
        elementId: 'first',
        path: ['messages', 0],
      },
      {
        severity: 'warning',
        code: 'file-not-found',
        message: 'The file "a.uml.yaml" of the reference "third" does not exist',
        elementId: 'third',
        path: ['messages', 1, 'else', 0, 'messages', 0],
      },
    ]);
  });

  it.each<LinkedFile>([{ found: true, kind: 'class-diagram' }, { found: true }])(
    'name no kind for a file that is no sequence diagram: %o',
    (file) => {
      expect(sequenceLinkedFiles.findings(nested, new Map([['../b.uml.yaml', file]]))).toEqual([
        {
          severity: 'warning',
          code: 'file-not-a-sequence-diagram',
          message: 'The file "../b.uml.yaml" of the reference "second" is not a sequence diagram',
          elementId: 'second',
          path: ['messages', 1, 'messages', 0],
        },
      ]);
    },
  );

  it('are none for a sequence diagram and for a file that nothing is known of', () => {
    const files = new Map<string, LinkedFile>([
      ['a.uml.yaml', { found: true, kind: 'sequence-diagram' }],
    ]);

    expect(sequenceLinkedFiles.findings(nested, files)).toEqual([]);
  });
});
