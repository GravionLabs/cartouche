import { ANNOTATION_FIELDS } from '@gravionlabs/cartouche-format';
import {
  FRAGMENT_KINDS,
  MESSAGE_KINDS,
  PARTICIPANT_KINDS,
  SEQUENCE_DIAGRAM_KIND,
  SEQUENCE_DIAGRAM_VERSION,
  type SequenceDiagram,
  type SequenceItem,
  isFragment,
  sequenceDiagramKind,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import { describe } from 'vitest';
import {
  itRefusesBadInput,
  itRoundTrips,
  linkedAnnotations,
  nonEmpty,
  record,
  reference,
  uniquely,
} from '../testing-arbitraries';
import { FIELDS } from './fields';

const participant = record(
  { id: nonEmpty, name: nonEmpty, kind: fc.constantFrom(...PARTICIPANT_KINDS) },
  ['id', 'name', 'kind'],
);

/** A list of messages and fragments, with at most `levels` fragments inside one another. */
function items(participants: readonly string[], levels: number): fc.Arbitrary<SequenceItem[]> {
  const message = record(
    {
      id: nonEmpty,
      from: reference(participants),
      to: reference(participants),
      text: nonEmpty,
      kind: fc.constantFrom(...MESSAGE_KINDS),
      activate: fc.constant(true),
    },
    ['id', 'from', 'to', 'kind'],
  );
  const ref = record(
    {
      id: nonEmpty,
      ref: nonEmpty,
      over: fc.array(reference(participants), { minLength: 1, maxLength: 3 }),
      file: nonEmpty,
    },
    ['id', 'ref', 'over'],
  );
  const entry = fc.oneof({ weight: 3, arbitrary: message }, { weight: 1, arbitrary: ref });
  if (levels === 0) return fc.array(entry, { maxLength: 2 });
  const inner = items(participants, levels - 1);
  const branch = record({ label: nonEmpty, messages: inner }, ['messages']);
  const fragment = record(
    {
      fragment: fc.constantFrom(...FRAGMENT_KINDS),
      label: nonEmpty,
      messages: inner,
      else: fc.array(branch, { minLength: 1, maxLength: 2 }),
    },
    ['fragment', 'messages'],
  );
  return fc.array(fc.oneof({ weight: 2, arbitrary: entry }, { weight: 1, arbitrary: fragment }), {
    maxLength: 3,
  });
}

/** The items with ids that neither the participants nor other messages have. */
function withUniqueIds(list: readonly SequenceItem[], id: (id: string) => string): SequenceItem[] {
  return list.map((item) => {
    if (!isFragment(item)) return { ...item, id: id(item.id) };
    const messages = withUniqueIds(item.messages, id);
    const branches = item.else?.map((b) => ({ ...b, messages: withUniqueIds(b.messages, id) }));
    return { ...item, messages, ...(branches && { else: branches }) };
  });
}

function messageIds(list: readonly SequenceItem[]): string[] {
  return list.flatMap((item) =>
    isFragment(item)
      ? [item.messages, ...(item.else ?? []).map((b) => b.messages)].flatMap(messageIds)
      : [item.id],
  );
}

/** Any sequence diagram in the normal form of the reader. */
const diagrams: fc.Arbitrary<SequenceDiagram> = fc
  .array(participant, { maxLength: 4 })
  .chain((generated) => {
    const first = uniquely();
    const participants = generated.map((p) => ({ ...p, id: first(p.id) }));
    const ids = participants.map((p) => p.id);
    return items(ids, 3).chain((list) => {
      const id = uniquely();
      ids.forEach(id);
      const messages = withUniqueIds(list, id);
      const group = record(
        {
          id: nonEmpty,
          name: nonEmpty,
          color: fc.constantFrom('red' as const, '#12abEF' as const),
          participants: fc.array(reference(ids), { maxLength: 3 }),
        },
        ['id', 'name', 'participants'],
      );
      const groups = fc
        .array(group, { minLength: 1, maxLength: 2 })
        .map((given) => given.map((g) => ({ ...g, id: id(g.id) })));
      const note = record(
        {
          on: fc.array(reference(ids), { minLength: 1, maxLength: 3 }),
          after: reference(messageIds(messages)),
          text: nonEmpty,
        },
        ['on', 'text'],
      );
      return record(
        {
          kind: fc.constant(SEQUENCE_DIAGRAM_KIND),
          version: fc.constant(SEQUENCE_DIAGRAM_VERSION),
          name: nonEmpty,
          description: nonEmpty,
          participants: fc.constant(participants),
          groups,
          messages: fc.constant(messages),
          notes: fc.array(note, { minLength: 1, maxLength: 3 }),
        },
        ['kind', 'version', 'name', 'participants', 'messages'],
      ).chain((diagram): fc.Arbitrary<SequenceDiagram> => {
        const elements = [
          ...ids,
          ...(diagram.groups ?? []).map((g) => g.id),
          ...messageIds(messages),
        ];
        const list = fc.option(linkedAnnotations(elements), { nil: undefined });
        return list.map((given) => ({ ...diagram, ...(given && { annotations: given }) }));
      });
    });
  });

const parse = (input: string) => sequenceDiagramKind.parse(input).model;
const serialize = (model: SequenceDiagram) => sequenceDiagramKind.serialize(model);

describe('sequence diagram file, property-based', () => {
  itRoundTrips(diagrams, parse, serialize);
  itRefusesBadInput(
    diagrams,
    parse,
    serialize,
    { kind: SEQUENCE_DIAGRAM_KIND, version: SEQUENCE_DIAGRAM_VERSION, name: 'A' },
    [...new Set([...Object.values(FIELDS), ...Object.values(ANNOTATION_FIELDS)].flat())],
  );
});
