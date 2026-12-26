import { describe, expect, it } from 'vitest';
import { writeJson, readYaml } from '@gravionlabs/cartouche-format';
import {
  type ActivityDiagram,
  activityDiagramKind,
  parseActivityDiagram,
  serializeActivityDiagram,
  serializeActivityDiagramJson,
} from '@gravionlabs/cartouche-uml';
import format from '../../../../docs/specs/activity-diagram-format.md?raw';

/** The sample of the description of the format. */
const sample = /```yaml\n([\s\S]*?)```/.exec(format)![1]!;

describe('serializeActivityDiagram', () => {
  it('writes the sample of the description back byte for byte', () => {
    expect(serializeActivityDiagram(parseActivityDiagram(sample))).toBe(sample);
  });

  it('writes a new diagram with the head only', () => {
    expect(serializeActivityDiagram(activityDiagramKind.create('New'))).toBe(
      'kind: activity-diagram\nversion: 1\nname: New\n',
    );
  });

  it('orders the keys, leaves out the type action and rounds positions', () => {
    const diagram: ActivityDiagram = {
      flows: [{ guard: 'g', to: 'a', from: 'a', id: 'f' }],
      nodes: [{ position: { x: -0.4, y: 1.5 }, name: 'N', type: 'action', id: 'a' }],
      name: 'A',
      version: 1,
      kind: 'activity-diagram',
    };
    expect(serializeActivityDiagram(diagram)).toBe(
      'kind: activity-diagram\nversion: 1\nname: A\nnodes:\n  - id: a\n    name: N\n' +
        '    position:\n      x: 0\n      y: 2\n' +
        'flows:\n  - id: f\n    from: a\n    to: a\n    guard: g\n',
    );
  });

  it('writes lanes before the nodes and the lane of a node last, in a fixed order', () => {
    const diagram: ActivityDiagram = {
      ...activityDiagramKind.create('A'),
      nodes: [{ lane: 'l', position: { x: 1, y: 2 }, name: 'N', type: 'action', id: 'a' }],
      lanes: [{ name: 'L', id: 'l' }],
    };
    const text =
      'kind: activity-diagram\nversion: 1\nname: A\nlanes:\n  - id: l\n    name: L\n' +
      'nodes:\n  - id: a\n    name: N\n    position:\n      x: 1\n      y: 2\n    lane: l\n';
    expect(serializeActivityDiagram(diagram)).toBe(text);
    expect(serializeActivityDiagram(parseActivityDiagram(text))).toBe(text);
    const json = serializeActivityDiagramJson(diagram);
    expect(json).toBe(writeJson(readYaml(text) as object));
    expect(serializeActivityDiagramJson(parseActivityDiagram(json))).toBe(json);
  });

  it('leaves out an empty list of lanes', () => {
    expect(serializeActivityDiagram({ ...activityDiagramKind.create('A'), lanes: [] })).toBe(
      'kind: activity-diagram\nversion: 1\nname: A\n',
    );
  });

  it('leaves out the name of a node of a type that has none', () => {
    const text = serializeActivityDiagram({
      ...activityDiagramKind.create('A'),
      nodes: [{ id: 'b', type: 'fork', name: 'N' }],
    });
    expect(text).not.toContain('name: N');
    expect(() => parseActivityDiagram(text)).not.toThrow();
  });
});

describe('the JSON copy of an activity diagram', () => {
  const model = parseActivityDiagram(sample);

  it('is a file named *.uml.json with the keys of the YAML form in its order', async () => {
    const exporter = activityDiagramKind.exporters.find(({ id }) => id === 'json')!;
    const [file] = await exporter.export(model, { baseName: 'order' });
    expect(file).toMatchObject({ name: 'order.uml.json', mediaType: 'application/json' });
    expect(file!.content).toBe(writeJson(readYaml(sample) as object));
  });

  it('reads back as the same model, and writes the same bytes', () => {
    const json = serializeActivityDiagramJson(model);
    const read = parseActivityDiagram(json);
    expect(read).toStrictEqual(model);
    expect(serializeActivityDiagramJson(read)).toBe(json);
  });
});
