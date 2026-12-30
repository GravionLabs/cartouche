import {
  FRAGMENT_KINDS,
  isFragment,
  isRef,
  MESSAGE_KINDS,
  PARTICIPANT_KINDS,
  readSequenceDiagramPlantUml,
  renderSequenceDiagramPlantUml,
  SEQUENCE_DIAGRAM_KIND,
  SEQUENCE_DIAGRAM_VERSION,
  type SequenceDiagram,
  type SequenceItem,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { nonEmpty, record, RUNS } from '../testing-arbitraries';

/** Text as PlantUML holds it: on one line, without space around it. */
const value = fc
  .oneof(
    nonEmpty,
    fc.constantFrom('a : b', 'o- x', '*.txt', '"a" <b> {d} \\n @enduml', "/' e '/", '#red', 'end'),
  )
  .map((v) => v.replace(/[\s\p{Cc}\p{Co}]+/gu, ' ').trim())
  .filter((v) => v !== '');

/** Up to two participants from left to right, as a note or reference is written. */
const span = (ids: readonly string[]) =>
  fc
    .uniqueArray(fc.nat(ids.length - 1), { minLength: 1, maxLength: 2 })
    .map((at) => at.sort((a, b) => a - b).map((i) => ids[i]!));

function items(ids: readonly string[], levels: number): fc.Arbitrary<SequenceItem[]> {
  const participant = fc.constantFrom(...ids);
  const message = record(
    {
      id: fc.constant(''),
      from: participant,
      to: participant,
      text: value,
      kind: fc.constantFrom(...MESSAGE_KINDS),
      activate: fc.constant(true),
    },
    ['id', 'from', 'to', 'kind'],
  );
  const ref = record({ id: fc.constant(''), ref: value, over: span(ids) }, ['id', 'ref', 'over']);
  const entry = fc.oneof({ weight: 4, arbitrary: message }, { weight: 1, arbitrary: ref });
  if (levels === 0) return fc.array(entry, { maxLength: 3 });
  const inner = items(ids, levels - 1);
  const fragment = record(
    {
      fragment: fc.constantFrom(...FRAGMENT_KINDS),
      label: value,
      messages: inner,
      else: fc.array(record({ label: value, messages: inner }, ['messages']), {
        minLength: 1,
        maxLength: 2,
      }),
    },
    ['fragment', 'messages'],
  );
  return fc.array(fc.oneof({ weight: 3, arbitrary: entry }, { weight: 1, arbitrary: fragment }), {
    maxLength: 4,
  });
}

/**
 * The items with ids, and without what the writer lists as not shown: `create` for a participant
 * that took part already, a second `destroy`, and `activate` where PlantUML takes none.
 */
function showable(list: readonly SequenceItem[]): SequenceItem[] {
  let next = 0;
  const seen = new Set<string>();
  const destroyed = new Set<string>();
  const active = new Map<string, number>();
  const walk = (given: readonly SequenceItem[]): SequenceItem[] =>
    given.map((item) => {
      if (isFragment(item)) {
        const messages = walk(item.messages);
        const branches = item.else?.map((b) => ({ ...b, messages: walk(b.messages) }));
        return { ...item, messages, ...(branches && { else: branches }) };
      }
      const id = `e${++next}`;
      if (isRef(item)) {
        item.over.forEach((p) => seen.add(p));
        return { ...item, id };
      }
      const { activate, ...message } = item;
      const { from, to } = message;
      let { kind } = message;
      if (kind === 'create' && (from === to || seen.has(to))) kind = 'sync';
      if (kind === 'destroy' && destroyed.has(to)) kind = 'sync';
      seen.add(from).add(to);
      const stays = kind === 'reply' && from === to && (active.get(to) ?? 0) > 0;
      if (kind === 'reply' && !(stays && activate)) {
        active.set(from, Math.max(0, (active.get(from) ?? 0) - 1));
      }
      if (kind === 'destroy') {
        destroyed.add(to);
        active.set(to, 0);
      }
      const activates = activate === true && !stays && !destroyed.has(to);
      if (activates) active.set(to, (active.get(to) ?? 0) + 1);
      return { ...message, id, kind, ...(activates && { activate: true }) };
    });
  return walk(list);
}

function ids(list: readonly SequenceItem[]): string[] {
  return list.flatMap((item) =>
    isFragment(item)
      ? [item, ...(item.else ?? [])].flatMap((branch) => ids(branch.messages))
      : [item.id],
  );
}

/** Who is created by a message. */
function created(list: readonly SequenceItem[]): ReadonlySet<string> {
  return new Set(
    list.flatMap((item) => {
      if (isRef(item)) return [];
      if (!isFragment(item)) return item.kind === 'create' ? [item.to] : [];
      return [item, ...(item.else ?? [])].flatMap((branch) => [...created(branch.messages)]);
    }),
  );
}

const diagrams: fc.Arbitrary<SequenceDiagram> = fc
  .array(record({ name: value, kind: fc.constantFrom(...PARTICIPANT_KINDS) }, ['name', 'kind']), {
    minLength: 1,
    maxLength: 4,
  })
  .chain((given) => {
    const participants = given.map((p, i) => ({ ...p, id: `p${i}` }));
    const names = participants.map((p) => p.id);
    return items(names, 2).chain((list) => {
      const messages = showable(list);
      const entries = ids(messages);
      const note = record(
        { on: span(names), after: fc.constantFrom('', ...entries), text: value },
        ['on', 'after', 'text'],
      ).map(({ after, ...n }) => ({ ...n, ...(after && { after }) }));
      // Groups of participants that stand beside each other.
      const group = record(
        { name: value, color: fc.constantFrom('red' as const, '#12abEF' as const) },
        ['name'],
      );
      return fc
        .record({
          name: value,
          numbered: fc.boolean(),
          notes: fc.array(note, { maxLength: 3 }),
          groups: fc.array(fc.tuple(group, fc.integer({ min: 1, max: 2 })), { maxLength: 2 }),
        })
        .map(({ name, numbered, notes: drawn, groups }) => {
          // A note takes part: PlantUML cannot create a participant after one on it.
          const made = created(messages);
          const notes = drawn.filter(({ on }) => !on.some((p) => made.has(p)));
          let at = 0;
          const boxes = groups.flatMap(([g, size], i) => {
            const inside = names.slice(at, (at += size));
            return inside.length > 0 ? [{ ...g, id: `g${i}`, participants: inside }] : [];
          });
          return {
            kind: SEQUENCE_DIAGRAM_KIND,
            version: SEQUENCE_DIAGRAM_VERSION,
            name,
            ...(numbered && { numbered }),
            participants,
            ...(boxes.length > 0 && { groups: boxes }),
            messages,
            ...(notes.length > 0 && { notes }),
          };
        });
    });
  });

/**
 * The diagram with places in place of ids, without the exact color of a group, and with the notes in
 * the order of the entries they follow.
 */
function shown({ participants, groups, messages, notes, ...rest }: SequenceDiagram) {
  const place = (id: string) => participants.findIndex((p) => p.id === id);
  const order = ids(messages);
  const walk = (list: readonly SequenceItem[]): unknown[] =>
    list.map((item) => {
      if (isFragment(item)) {
        const branches = item.else?.map((b) => ({ ...b, messages: walk(b.messages) }));
        return { ...item, messages: walk(item.messages), ...(branches && { else: branches }) };
      }
      if (isRef(item)) return { ref: item.ref, over: item.over.map(place) };
      const { id: _id, from, to, ...message } = item;
      return { ...message, from: place(from), to: place(to) };
    });
  return {
    ...rest,
    participants: participants.map(({ name, kind }) => ({ name, kind })),
    groups: (groups ?? []).map(({ name, color, participants: inside }) => ({
      name,
      colored: color !== undefined,
      participants: inside.map(place),
    })),
    messages: walk(messages),
    notes: (notes ?? [])
      .map(({ on, after, text }) => ({
        on: on.map(place),
        after: after === undefined ? -1 : order.indexOf(after),
        text,
      }))
      .sort((a, b) => a.after - b.after),
  };
}

describe('reading PlantUML sequence diagrams, property-based', () => {
  it('reads back what the writer wrote', () => {
    fc.assert(
      fc.property(diagrams, (diagram) => {
        const { model, notes } = readSequenceDiagramPlantUml(
          renderSequenceDiagramPlantUml(diagram),
        );
        expect(shown(model)).toStrictEqual(shown(diagram));
        expect(notes).toEqual([]);
      }),
      RUNS,
    );
  });
});
