import { type DocumentPath, readAnnotations } from '@gravionlabs/cartouche-format';
import {
  color,
  compact,
  element,
  fail,
  flag,
  idReader,
  list,
  mapping,
  member,
  optional,
  readDocument,
  required,
} from '../read';
import { sequenceDiagramAnnotations } from './annotations';
import { FIELDS } from './fields';
import {
  type Branch,
  FRAGMENT_KINDS,
  type Fragment,
  type InteractionRef,
  MESSAGE_KINDS,
  type Message,
  type Note,
  PARTICIPANT_KINDS,
  type Participant,
  type ParticipantGroup,
  SEQUENCE_DIAGRAM_KIND,
  SEQUENCE_DIAGRAM_VERSION,
  type SequenceDiagram,
  type SequenceItem,
} from './model';

/**
 * A sequence diagram from its text, all or nothing (ADR 0002, rule 12). References to participants
 * and messages are not checked here: a diagram with a dangling one can be opened and repaired.
 *
 * @throws DiagramFormatError with the path of the value in the document
 */
export function parseSequenceDiagram(text: string): SequenceDiagram {
  const file = readDocument(
    text,
    SEQUENCE_DIAGRAM_KIND,
    SEQUENCE_DIAGRAM_VERSION,
    'sequence diagram',
    FIELDS.diagram,
  );
  // Participants, groups, messages, and the notes and frames of `annotations` share one name space.
  const id = idReader();

  const item = (value: unknown, at: DocumentPath): SequenceItem => {
    const record = mapping(value, at);
    if (Object.hasOwn(record, 'fragment')) return fragment(value, at);
    return Object.hasOwn(record, 'ref') ? reference(value, at) : message(value, at);
  };

  const named = (value: unknown, at: DocumentPath): string[] => {
    const ids = list(value, at, required);
    if (ids.length === 0) fail(at, 'must name at least one participant');
    return ids;
  };

  const reference = (value: unknown, at: DocumentPath): InteractionRef => {
    const record = element(value, FIELDS.reference, at);
    const own = id(record, at);
    const ref = required(record['ref'], [...at, 'ref']);
    const over = named(record['over'], [...at, 'over']);
    const file = optional(record['file'], [...at, 'file']);
    return compact<InteractionRef>({ id: own, ref, over, file });
  };

  const message = (value: unknown, at: DocumentPath): Message => {
    const record = element(value, FIELDS.message, at);
    return compact<Message>({
      id: id(record, at),
      from: required(record['from'], [...at, 'from']),
      to: required(record['to'], [...at, 'to']),
      text: optional(record['text'], [...at, 'text']),
      kind: member(record['kind'], MESSAGE_KINDS, [...at, 'kind']),
      activate: flag(record['activate'], [...at, 'activate']),
    });
  };

  const fragment = (value: unknown, at: DocumentPath): Fragment => {
    const record = element(value, FIELDS.fragment, at);
    const kind = member(record['fragment'], FRAGMENT_KINDS, [...at, 'fragment']);
    const label = optional(record['label'], [...at, 'label']);
    // In the order of the file, so that a repeated id is reported where it is repeated.
    const messages = list(record['messages'], [...at, 'messages'], item);
    const branches = list(record['else'], [...at, 'else'], branch);
    return compact<Fragment>({
      fragment: kind,
      label,
      messages,
      else: branches.length > 0 ? branches : undefined,
    });
  };

  const branch = (value: unknown, at: DocumentPath): Branch => {
    const record = element(value, FIELDS.branch, at);
    return compact<Branch>({
      label: optional(record['label'], [...at, 'label']),
      messages: list(record['messages'], [...at, 'messages'], item),
    });
  };

  const name = required(file['name'], ['name']);
  const description = optional(file['description'], ['description']);
  const numbered = flag(file['numbered'], ['numbered']);
  const participants = list(file['participants'], ['participants'], (value, at): Participant => {
    const record = element(value, FIELDS.participant, at);
    return {
      id: id(record, at),
      name: required(record['name'], [...at, 'name']),
      kind: member(record['kind'], PARTICIPANT_KINDS, [...at, 'kind']),
    };
  });
  const groups = list(file['groups'], ['groups'], (value, at): ParticipantGroup => {
    const record = element(value, FIELDS.group, at);
    return compact<ParticipantGroup>({
      id: id(record, at),
      name: required(record['name'], [...at, 'name']),
      color: color(record['color'], [...at, 'color']),
      participants: list(record['participants'], [...at, 'participants'], required),
    });
  });
  const messages = list(file['messages'], ['messages'], item);
  const notes = list(file['notes'], ['notes'], (value, at): Note => {
    const record = element(value, FIELDS.note, at);
    return compact<Note>({
      // One participant is written without a list.
      on: Array.isArray(record['on'])
        ? named(record['on'], [...at, 'on'])
        : [required(record['on'], [...at, 'on'])],
      after: optional(record['after'], [...at, 'after']),
      text: required(record['text'], [...at, 'text']),
    });
  });
  const annotations = readAnnotations(file['annotations'], id, sequenceDiagramAnnotations);

  return compact<SequenceDiagram>({
    kind: SEQUENCE_DIAGRAM_KIND,
    version: SEQUENCE_DIAGRAM_VERSION,
    name,
    description,
    numbered,
    participants,
    groups: groups.length > 0 ? groups : undefined,
    messages,
    notes: notes.length > 0 ? notes : undefined,
    annotations,
  });
}
