// Every file of `samples/`, which the new dialog and the site list: read, checked and drawn.
import { ancestorsOf, nestingOf } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';
import { activityDiagramKind } from './activity/kind';
import type { ActivityDiagram } from './activity/model';
import { classDiagramKind } from './class/kind';
import { layoutClassDiagram } from './class/layout';
import type { ClassDiagram } from './class/model';
import { componentDiagramKind } from './component/kind';
import { drawClassRelations } from './class/relations';
import { deploymentDiagramKind } from './deployment/kind';
import { sequenceDiagramKind } from './sequence/kind';
import { layoutSequenceDiagram } from './sequence/layout';
import { isFragment, type SequenceDiagram, type SequenceItem } from './sequence/model';
import { stateDiagramKind } from './state/kind';
import { useCaseDiagramKind } from './use-case/kind';

const samples = Object.entries(
  import.meta.glob('../../../samples/*.uml.yaml', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
).map(([path, text]) => ({ name: path.split('/').pop()!, text }));

const kinds = [
  classDiagramKind,
  sequenceDiagramKind,
  stateDiagramKind,
  activityDiagramKind,
  componentDiagramKind,
  useCaseDiagramKind,
  deploymentDiagramKind,
];
const kindOf = (text: string) => kinds.find(({ id }) => text.startsWith(`kind: ${id}\n`));

describe('the samples', () => {
  it.each(kinds)('hold at least three of $id', (kind) => {
    expect(samples.filter(({ text }) => kindOf(text) === kind).length).toBeGreaterThanOrEqual(3);
  });

  it.each(samples)('$name has a title and a description, no finding, and is drawn', ({ text }) => {
    const kind = kindOf(text)!;
    const { model } = kind.parse(text);

    // Each kind gets the model that its own parser made.
    expect((model as { description?: string }).description).toBeTruthy();
    expect((model as { name: string }).name).toBeTruthy();
    expect(kind.validate(model as never)).toEqual([]);
    expect(kind.svg(model as never, { theme: 'light' })).toMatch(/^<svg[\s>]/);
  });
});

describe('the activity diagram samples', () => {
  const activities = samples
    .filter(({ text }) => kindOf(text) === activityDiagramKind)
    .map(({ text }) => activityDiagramKind.parse(text).model as ActivityDiagram);

  // That such a sample has no finding, a node without a lane among them, is checked above.
  it('show at least three lanes, each with a node', () => {
    const laned = activities.filter(
      ({ lanes = [], nodes }) =>
        lanes.length >= 3 && lanes.every(({ id }) => nodes.some(({ lane }) => lane === id)),
    );

    expect(laned.length).toBeGreaterThanOrEqual(1);
  });
});

type Box = { x: number; y: number; width: number; height: number };

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** The pairs of boxes of which one lies over the other. */
const over = (some: readonly (readonly [string, Box])[]) =>
  some.flatMap(([name, box], i) =>
    some
      .slice(i + 1)
      .filter(([, other]) => overlaps(box, other))
      .map(([other]) => `${name} / ${other}`),
  );

const classSamples = samples.filter(({ text }) => kindOf(text) === classDiagramKind);

describe('the layout of the class diagram samples', () => {
  it.each(classSamples)('$name has no element over another it does not lie in', ({ text }) => {
    const model = classDiagramKind.parse(text).model as ClassDiagram;
    const layout = layoutClassDiagram(model);
    const boxes = (ids: readonly { id: string }[]) =>
      ids.map(({ id }) => [id, layout.elements.get(id)!] as const);
    const cards = boxes(model.classes);
    const { relations, texts } = drawClassRelations(model, layout);

    expect(over(cards)).toEqual([]);
    const nesting = nestingOf(model.packages);
    /** A package and those around it. */
    const around = (id: string) => [id, ...ancestorsOf(nesting, id)];
    const beside = model.packages.flatMap((a, i) =>
      model.packages
        .slice(i + 1)
        .filter((b) => !around(a.id).includes(b.id) && !around(b.id).includes(a.id))
        .flatMap((b) => over(boxes([a, b]))),
    );
    expect(beside).toEqual([]);
    const strangers = model.packages.flatMap(({ id }) =>
      model.classes
        .filter((c) => c.package === undefined || !around(c.package).includes(id))
        .filter((c) => overlaps(layout.elements.get(id)!, layout.elements.get(c.id)!))
        .map((c) => `${c.id} in ${id}`),
    );
    expect(strangers).toEqual([]);

    // No text over a card or another text, and no line across a card it does not end at.
    const labels = texts.map((t) => [`${t.relationId} ${t.role}`, t.box] as const);
    expect(over(labels)).toEqual([]);
    expect(
      labels.flatMap(([name, box]) =>
        cards.filter(([, card]) => overlaps(box, card)).map(([id]) => `${name} over ${id}`),
      ),
    ).toEqual([]);
    const crossed = relations.flatMap(({ relation, points }) =>
      cards
        .filter(([id]) => id !== relation.from && id !== relation.to)
        .filter(([, card]) =>
          points.slice(1).some((to, i) => {
            const from = points[i]!;
            return overlaps(card, {
              x: Math.min(from.x, to.x),
              y: Math.min(from.y, to.y),
              width: Math.abs(to.x - from.x) || 1,
              height: Math.abs(to.y - from.y) || 1,
            });
          }),
        )
        .map(([id]) => `${relation.id} across ${id}`),
    );
    expect(crossed).toEqual([]);
  });
});

const fragmentsOf = (items: readonly SequenceItem[]): string[] =>
  items
    .filter(isFragment)
    .flatMap((fragment) => [
      fragment.fragment,
      ...[fragment, ...(fragment.else ?? [])].flatMap(({ messages }) => fragmentsOf(messages)),
    ]);

describe('the sequence diagram samples', () => {
  const sequences = samples.filter(({ text }) => kindOf(text) === sequenceDiagramKind);
  const read = (text: string) => sequenceDiagramKind.parse(text).model as SequenceDiagram;

  it.each(sequences)('$name has no element over another', ({ text }) => {
    const diagram = read(text);
    const { elements } = layoutSequenceDiagram(diagram);
    // A fragment and a group are frames around what they hold; everything else stands on its own.
    const frames = new Set(diagram.groups?.map(({ id }) => id));
    const boxes = [...elements].filter(([id]) => !id.startsWith('@messages') && !frames.has(id));

    expect(over(boxes)).toEqual([]);
  });

  it('show a critical region and a reference in the checkout', () => {
    const checkout = read(sequences.find(({ name }) => name === 'shop-checkout.uml.yaml')!.text);

    expect(fragmentsOf(checkout.messages)).toContain('critical');
    expect(checkout.messages.some((item) => 'ref' in item)).toBe(true);
  });
});
