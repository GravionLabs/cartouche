import { describe, expect, it } from 'vitest';
import type { DiagramKind, DiagramLayout } from '@gravionlabs/cartouche-format';
import { classDiagramKind } from '../class/kind';
import type { ClassDiagram } from '../class/model';
import { sequenceElements } from '../sequence/elements';
import { sequenceDiagramKind } from '../sequence/kind';
import { type SequenceDiagram, isFragment, type SequenceItem } from '../sequence/model';
import { activityDiagramKind } from '../activity/kind';
import {
  largeActivityDiagram,
  largeClassDiagram,
  largeNestedClassDiagram,
  largeSequenceDiagram,
} from './large';

/** What the kind makes of a generated diagram. */
function use<T, L extends DiagramLayout>(kind: DiagramKind<T, L>, model: T) {
  return {
    findings: kind.validate(model),
    reread: kind.parse(kind.serialize(model)).model,
    svg: kind.svg(model, {}),
  };
}

function countMessages(items: readonly SequenceItem[]): number {
  return items.reduce((sum, item) => {
    if (!isFragment(item)) return sum + 1;
    const branches = [item, ...(item.else ?? [])];
    return sum + branches.reduce((inner, b) => inner + countMessages(b.messages), 0);
  }, 0);
}

/** How deep fragments are nested. */
function depth(items: readonly SequenceItem[]): number {
  return Math.max(
    0,
    ...items.map((item) =>
      isFragment(item)
        ? 1 + Math.max(...[item, ...(item.else ?? [])].map((b) => depth(b.messages)))
        : 0,
    ),
  );
}

describe('largeNestedClassDiagram', () => {
  const model = largeNestedClassDiagram(200);

  it('has the classes of the flat one, in packages three levels deep', () => {
    expect(model.classes).toEqual(largeClassDiagram(200).classes);
    const parentOf = new Map(model.packages.map(({ id, parent }) => [id, parent]));
    expect(['pkg-20', 'module-4', 'system-2'].map((id) => parentOf.get(id))).toEqual([
      'module-4',
      'system-2',
      undefined,
    ]);
  });

  it('is drawn and read again as it was written, without findings', () => {
    const { findings, reread, svg } = use(classDiagramKind, model);
    expect(findings).toEqual([]);
    expect(reread).toEqual(model);
    expect(svg).toContain('<svg');
  });
});

describe.each([50, 200, 500])('largeClassDiagram(%i)', (size) => {
  const model: ClassDiagram = largeClassDiagram(size);

  it('is the same every time', () => {
    expect(largeClassDiagram(size)).toEqual(model);
    expect(largeClassDiagram(size, 2)).not.toEqual(model);
  });

  it('has the classes with packages, members and relations', () => {
    expect(model.classes).toHaveLength(size);
    expect(model.packages).toHaveLength(size / 10);
    expect(model.relations).toHaveLength(size * 1.3);
    for (const c of model.classes) expect(c.attributes.length + c.methods.length).toBe(7);
    expect(new Set(model.relations.map(({ kind }) => kind)).size).toBe(6);
  });

  it('is drawn and read again as it was written, without findings', () => {
    const { findings, reread, svg } = use(classDiagramKind, model);
    expect(findings).toEqual([]);
    expect(reread).toEqual(model);
    expect(svg).toContain('<svg');
  });
});

describe.each([50, 200, 500])('largeSequenceDiagram(%i)', (size) => {
  const model: SequenceDiagram = largeSequenceDiagram(size);

  it('is the same every time', () => {
    expect(largeSequenceDiagram(size)).toEqual(model);
    expect(largeSequenceDiagram(size, 2)).not.toEqual(model);
  });

  it('has the messages with nested fragments and notes', () => {
    expect(countMessages(model.messages)).toBe(size);
    expect(depth(model.messages)).toBe(3);
    expect(model.notes).toHaveLength(size / 10);
    expect(sequenceElements(model).length).toBeGreaterThan(size);
  });

  it('is drawn and read again as it was written, without findings', () => {
    const { findings, reread, svg } = use(sequenceDiagramKind, model);
    expect(findings).toEqual([]);
    expect(reread).toEqual(model);
    expect(svg).toContain('<svg');
  });
});

describe('largeActivityDiagram(200)', () => {
  const model = largeActivityDiagram(200);

  it('is the same every time, with nodes of every type', () => {
    expect(largeActivityDiagram(200)).toEqual(model);
    expect(model.nodes).toHaveLength(200);
    expect(new Set(model.nodes.map(({ type }) => type)).size).toBe(5);
    expect(model.flows.length).toBeGreaterThan(200);
  });

  it('is drawn and read again as it was written', () => {
    expect(activityDiagramKind.parse(activityDiagramKind.serialize(model)).model).toEqual(model);
    expect(activityDiagramKind.svg(model, {})).toContain('<svg');
  });
});
