import { describe, expect, it } from 'vitest';
import { readYaml, writeJson } from '@gravionlabs/cartouche-format';
import {
  type MindMap,
  mindMapKind,
  parseMindMap,
  serializeMindMap,
  serializeMindMapJson,
} from '@gravionlabs/cartouche-mindmap';
import format from '../../../docs/specs/mindmap-format.md?raw';

/** The sample of the description of the format. */
const sample = /```yaml\n([\s\S]*?)```/.exec(format)![1]!;

describe('serializeMindMap', () => {
  it('writes the sample of the description back byte for byte', () => {
    expect(serializeMindMap(parseMindMap(sample))).toBe(sample);
  });

  it('writes a new mind map with its root', () => {
    expect(serializeMindMap(mindMapKind.create('New'))).toBe(
      'kind: mindmap\nversion: 1\nname: New\nroot:\n  id: root\n  text: New\n',
    );
  });

  it('orders the keys and leaves out empty lists and texts', () => {
    const mindMap: MindMap = {
      root: {
        children: [{ children: [], text: 'A', id: 'a' }],
        color: 'red',
        text: 'R',
        id: 'r',
      },
      description: '',
      name: 'A',
      version: 1,
      kind: 'mindmap',
    };
    expect(serializeMindMap(mindMap)).toBe(
      'kind: mindmap\nversion: 1\nname: A\nroot:\n  id: r\n  text: R\n  color: red\n' +
        '  children:\n    - id: a\n      text: A\n',
    );
  });

  it('writes the JSON copy with the fields of the file, which reads back', async () => {
    const model = parseMindMap(sample);
    const content = serializeMindMapJson(model);
    expect(content).toBe(writeJson(readYaml(sample) as object));
    expect(parseMindMap(content)).toStrictEqual(model);

    const exporter = mindMapKind.exporters.find((e) => e.id === 'json');
    expect(await exporter!.export(model, { baseName: 'trip' })).toEqual([
      { name: 'trip.mindmap.json', mediaType: 'application/json', content },
    ]);
  });
});
