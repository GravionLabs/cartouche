import { describe, expect, it } from 'vitest';
import { writeJson, readYaml } from '@gravionlabs/cartouche-format';
import {
  type StateDiagram,
  parseStateDiagram,
  serializeStateDiagram,
  serializeStateDiagramJson,
  stateDiagramKind,
} from '@gravionlabs/cartouche-uml';
import format from '../../../../docs/specs/state-diagram-format.md?raw';

/** The sample of the description of the format. */
const sample = /```yaml\n([\s\S]*?)```/.exec(format)![1]!;

describe('serializeStateDiagram', () => {
  it('writes the sample of the description back byte for byte', () => {
    expect(serializeStateDiagram(parseStateDiagram(sample))).toBe(sample);
  });

  it('writes a new diagram with the head only', () => {
    expect(serializeStateDiagram(stateDiagramKind.create('New'))).toBe(
      'kind: state-diagram\nversion: 1\nname: New\n',
    );
  });

  it('orders the keys and leaves out the type state', () => {
    const diagram: StateDiagram = {
      transitions: [{ action: 'c', guard: 'b', trigger: 'a', to: 's', from: 's', id: 't' }],
      states: [{ exit: 'z', do: 'y', entry: 'x', name: 'S', type: 'state', id: 's' }],
      name: 'A',
      version: 1,
      kind: 'state-diagram',
    };
    expect(serializeStateDiagram(diagram)).toBe(
      'kind: state-diagram\nversion: 1\nname: A\nstates:\n  - id: s\n    name: S\n' +
        '    entry: x\n    do: y\n    exit: z\n' +
        'transitions:\n  - id: t\n    from: s\n    to: s\n    trigger: a\n    guard: b\n    action: c\n',
    );
  });

  it('leaves out the position of a state that others lie in', () => {
    const text = serializeStateDiagram({
      ...stateDiagramKind.create('A'),
      states: [
        { id: 'p', type: 'state', name: 'P', position: { x: 5, y: 5 } },
        { id: 'c', type: 'state', name: 'C', parent: 'p', position: { x: -0.4, y: 1.5 } },
      ],
    });
    expect(text).not.toContain('x: 5');
    expect(text).toContain('x: 0\n      y: 2\n');
    expect(() => parseStateDiagram(text)).not.toThrow();
  });
});

describe('the JSON copy of a state diagram', () => {
  const model = parseStateDiagram(sample);

  it('is a file named *.uml.json with the keys of the YAML form in its order', async () => {
    const exporter = stateDiagramKind.exporters.find(({ id }) => id === 'json')!;
    const [file] = await exporter.export(model, { baseName: 'order' });
    expect(file).toMatchObject({ name: 'order.uml.json', mediaType: 'application/json' });
    expect(file!.content).toBe(writeJson(readYaml(sample) as object));
  });

  it('reads back as the same model, and writes the same bytes', () => {
    const json = serializeStateDiagramJson(model);
    const read = parseStateDiagram(json);
    expect(read).toStrictEqual(model);
    expect(serializeStateDiagramJson(read)).toBe(json);
  });
});
