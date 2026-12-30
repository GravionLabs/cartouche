import { type Annotation, formatPath, type Rect } from '@gravionlabs/cartouche-format';
import {
  addMessage,
  addParticipant,
  layoutSequenceDiagram,
  parseSequenceDiagram,
  type SequenceDiagram,
  sequenceDiagramKind,
  validateSequenceDiagram,
} from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';
import sample from '../../../../docs/examples/place-order.uml.yaml?raw';

const HEAD = `kind: sequence-diagram
version: 1
name: Pay
participants:
  - id: shop
    name: Shop
    kind: control
  - id: bank
    name: Bank
    kind: boundary
groups:
  - id: system
    name: System
    participants:
      - shop
messages:
  - id: charge
    from: shop
    to: bank
    text: charge
    kind: sync
    activate: true
  - fragment: alt
    label: paid
    messages:
      - id: receipt
        ref: Print the receipt
        over:
          - shop
    else:
      - label: refused
        messages:
          - id: charged
            from: bank
            to: shop
            text: no
            kind: reply
notes:
  - on: shop
    after: charge
    text: Waits.
`;
const TEXT = `${HEAD}annotations:
  - id: why
    type: note
    text: Sent again after 5 s.
    to: charge
  - id: phase
    type: frame
    name: Phase 1
    color: teal
    around:
      - charge
      - receipt
`;

const kind = sequenceDiagramKind;
const parse = (text: string) => parseSequenceDiagram(text);
const withAnnotations = (model: SequenceDiagram, annotations: readonly Annotation[]) =>
  kind.annotations!.replace(model, annotations);
const note = (id: string, to: string, text = 'Why is this so?'): Annotation => ({
  id,
  type: 'note',
  text,
  to,
});
const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const holds = (outer: Rect, inner: Rect) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;

describe('the file of a sequence diagram with notes and frames', () => {
  it('is written back byte by byte, as YAML and as JSON', async () => {
    const model = parse(TEXT);
    const json = kind.exporters.find(({ id }) => id === 'json')!;
    const [copy] = await json.export(model, { baseName: 'a' });

    expect(kind.serialize(model)).toBe(TEXT);
    expect(parse(copy!.content as string)).toStrictEqual(model);
  });

  it('is as before without them', () => {
    expect(parse(HEAD)).not.toHaveProperty('annotations');
    expect(kind.serialize(parse(HEAD))).toBe(HEAD);
    expect(kind.layout(parse(HEAD))).not.toHaveProperty('annotations');
  });

  it.each([
    ['without a target', '    to: charge\n', '', 'annotations[0].to'],
    [
      'with a position',
      '    to: charge\n',
      '    to: charge\n    position: { x: 1, y: 2 }\n',
      'annotations[0].position',
    ],
    ['with the id of a message', 'id: why', 'id: receipt', 'annotations[0].id'],
  ])('is refused for a note %s', (_what, old, now, path) => {
    expect(() => parse(TEXT.replace(old, now))).toThrow(path);
  });
});

describe('the notes and frames of a sequence diagram', () => {
  it('may name participants, groups, messages and references, but no fragment or own note', () => {
    const model = parse(TEXT);
    const targets = ['shop', 'bank', 'system', 'charge', 'receipt', 'charged'];
    const known = withAnnotations(model, [
      ...targets.map((id) => note(`to-${id}`, id)),
      { id: 'all', type: 'frame', around: targets },
    ]);
    const unknown = withAnnotations(model, [
      note('a', '@messages[1]'),
      { id: 'b', type: 'frame', around: ['shop', '@notes[0]', 'a'] },
    ]);

    expect(kind.annotations!.targets(model)).toEqual(targets);
    expect(kind.annotations!.linkedNotesOnly).toBe(true);
    const clean = kind.validate(model);
    expect(kind.validate(known)).toEqual(clean);
    expect(
      validateSequenceDiagram(unknown)
        .slice(clean.length)
        .map(({ code, path }) => [code, formatPath(path)]),
    ).toEqual([
      ['unknown-note-target', 'annotations[0].to'],
      ['unknown-frame-element', 'annotations[1].around[1]'],
      ['unknown-frame-element', 'annotations[1].around[2]'],
    ]);
  });

  it('are found by id and by path, also with the name of a fragment as id', () => {
    const model = withAnnotations(parse(TEXT), [note('@messages[1]', 'charge')]);

    expect(kind.pathOf(model, '@messages[1]')).toEqual(['annotations', 0]);
    expect(kind.pathOf(model, '@@messages[1]')).toEqual(['messages', 1]);
    expect(kind.elementAt(model, ['annotations', 0, 'text'])).toBe('@messages[1]');
    expect(kind.elementAt(model, ['annotations', 4])).toBeUndefined();
    expect(kind.elementAt(parse(HEAD), ['annotations', 0])).toBeUndefined();
  });

  it('are the same ones in a newer model that still has them', () => {
    const model = parse(TEXT);
    const next = withAnnotations(model, [note('why', 'charge')]);
    expect(kind.carry!(model, next, ['why', 'phase', 'shop'])).toEqual(['why', 'shop']);
  });

  it('are left out again without changing the model', () => {
    const model = parse(TEXT);
    expect(kind.annotations!.replace(model, [])).toStrictEqual(parse(HEAD));
    expect(model).toStrictEqual(parse(TEXT));
  });

  it('keep their ids, and those they miss, from new elements', () => {
    const model = withAnnotations(parse(HEAD), [
      note('participant-1', 'message-1'),
      { id: 'f', type: 'frame', around: ['message-2'] },
    ]);
    const more = addParticipant(model, { name: 'New', kind: 'actor' });
    const last = addMessage(more, { from: 'shop', to: 'bank', kind: 'sync' });

    expect(more.participants.at(-1)!.id).toBe('participant-2');
    expect(last.messages.at(-1)).toMatchObject({ id: 'message-3' });
  });
});

describe('the picture of a sequence diagram with notes and frames', () => {
  it('has them in place without moving anything else, and grows for them', () => {
    const before = layoutSequenceDiagram(parse(HEAD));
    const { annotations, elements, bounds, ...after } = layoutSequenceDiagram(parse(TEXT));

    expect(after).toEqual({
      activations: before.activations,
      dividers: before.dividers,
      lifelines: before.lifelines,
      routes: before.routes,
    });
    for (const [id, rect] of before.elements) expect(elements.get(id)).toEqual(rect);
    expect([...elements.keys()].slice(before.elements.size)).toEqual(['phase', 'why']);
    for (const rect of [before.bounds, ...elements.values()]) {
      expect(holds(bounds, rect)).toBe(true);
    }
    for (const id of ['charge', 'receipt']) {
      expect(holds(annotations!.frames.get('phase')!.box, elements.get(id)!)).toBe(true);
    }
    expect(annotations!.lines.has('why')).toBe(true);
  });

  it('stand below without a line for an unknown target, also in a diagram without elements', () => {
    const lost = withAnnotations(parse(HEAD), [note('n', 'gone')]);
    const { annotations, bounds } = layoutSequenceDiagram(lost);
    expect(annotations!.lines.size).toBe(0);
    expect(annotations!.notes.get('n')!.y).toBeGreaterThan(
      layoutSequenceDiagram(parse(HEAD)).bounds.height,
    );
    expect(holds(bounds, annotations!.notes.get('n')!)).toBe(true);

    const empty = withAnnotations(kind.create('A'), [note('n', 'gone')]);
    expect(layoutSequenceDiagram(empty).bounds).toEqual(
      layoutSequenceDiagram(empty).annotations!.notes.get('n'),
    );
  });

  it.each([
    ['a small diagram', HEAD],
    ['the sample', sample],
  ])('covers no text, head, activation or own note of %s', (_what, text) => {
    const plain = parse(text);
    // Two notes to everything that can have one, so that they crowd each other.
    const model = withAnnotations(
      plain,
      kind
        .annotations!.targets(plain)
        .flatMap((id) => [note(`1 ${id}`, id), note(`2 ${id}`, id, 'A longer text. '.repeat(6))]),
    );
    const { annotations, elements, activations, dividers } = layoutSequenceDiagram(model);
    const LINE = 18;
    const covered = [...activations.map(({ rect }) => rect)];
    for (const [id, rect] of layoutSequenceDiagram(plain).elements) {
      const [list] = kind.pathOf(plain, id)!;
      const isFragment = dividers.has(id);
      if (!isFragment && list !== 'groups') covered.push(rect);
      // The name of a group or the operator of a fragment, and the start of each further branch.
      else covered.push({ ...rect, width: isFragment ? 60 : rect.width, height: LINE });
      for (const y of dividers.get(id) ?? [])
        covered.push({ x: rect.x, y, width: 60, height: LINE });
    }
    const notes = [...annotations!.notes];

    expect(notes).toHaveLength(2 * kind.annotations!.targets(plain).length);
    for (const [id, rect] of notes) {
      expect(
        covered.filter((other) => overlap(rect, other)),
        id,
      ).toEqual([]);
      const others = notes.filter(([other, box]) => other !== id && overlap(rect, box));
      expect(others, id).toEqual([]);
      expect(elements.get(id)).toEqual(rect);
    }
  });

  it('keeps the name of a frame off the heads above and the reference below', () => {
    const model = parse(TEXT.replace('      - receipt\n', ''));
    const { annotations, elements } = layoutSequenceDiagram(model);
    const name = annotations!.frames.get('phase')!.name!;
    for (const id of ['shop', 'bank', 'charge', 'receipt', '@notes[0]']) {
      expect(overlap(name, elements.get(id)!), id).toBe(false);
    }
  });

  it('draws frames behind and notes in front, and counts both', () => {
    const svg = kind.svg(parse(TEXT), {});
    const at = (text: string) => svg.indexOf(`>${text}<`);

    expect(at('Phase 1')).toBeGreaterThan(0);
    expect(at('Phase 1')).toBeLessThan(at('System'));
    expect(at('Sent again after 5 s.')).toBeGreaterThan(at('Waits.'));
    expect(svg).toContain('1 note and 1 frame');
  });

  it('gives what was removed no id that a note or frame names', () => {
    const now = parse(TEXT);
    const from: SequenceDiagram = {
      ...parse(HEAD),
      messages: [
        ...now.messages,
        { id: 'gone', from: 'shop', to: 'bank', kind: 'sync', text: 'Removed' },
      ],
    };
    const to = withAnnotations(now, [note('n', 'gone')]);
    const svg = kind.diffSvg!(from, to, {});

    expect(svg).toContain('>Removed<');
    expect(svg).toContain('>Why is this so?<');
    // Only the line of a note has these dashes.
    expect(svg).not.toContain('stroke-dasharray="4 3"');
  });
});
