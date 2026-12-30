import { annotationEntries, omitUnset, writeJson, writeYaml } from '@gravionlabs/cartouche-format';
import {
  type Branch,
  type Note,
  type Participant,
  type ParticipantGroup,
  type SequenceDiagram,
  type SequenceItem,
  isFragment,
  isRef,
} from './model';

/**
 * The file of a sequence diagram, the same bytes for the same model (ADR 0002, rules 9 and 10). The
 * keys of each mapping are built here in the order of `FIELDS`.
 */
export function serializeSequenceDiagram(diagram: SequenceDiagram): string {
  return writeYaml(documentEntry(diagram));
}

/** The JSON copy of a sequence diagram, with the fields of the file (ADR 0005). */
export function serializeSequenceDiagramJson(diagram: SequenceDiagram): string {
  return writeJson(documentEntry(diagram));
}

function documentEntry(diagram: SequenceDiagram): object {
  const { kind, version, name, description, numbered } = diagram;
  return omitUnset({
    kind,
    version,
    name,
    description,
    numbered: numbered || undefined,
    participants: diagram.participants.map(participantEntry),
    groups: diagram.groups?.map(groupEntry),
    messages: diagram.messages.map(itemEntry),
    notes: diagram.notes?.map(noteEntry),
    annotations: annotationEntries(diagram),
  });
}

function participantEntry({ id, name, kind }: Participant): object {
  return { id, name, kind };
}

function groupEntry({ id, name, color, participants }: ParticipantGroup): object {
  return omitUnset({ id, name, color, participants });
}

function itemEntry(item: SequenceItem): object {
  if (isFragment(item)) {
    return omitUnset({
      fragment: item.fragment,
      label: item.label,
      messages: item.messages.map(itemEntry),
      else: item.else?.map(branchEntry),
    });
  }
  if (isRef(item)) {
    const { id, ref, over, file } = item;
    return omitUnset({ id, ref, over, file });
  }
  const { id, from, to, text, kind, activate } = item;
  return omitUnset({ id, from, to, text, kind, activate: activate || undefined });
}

function branchEntry({ label, messages }: Branch): object {
  return omitUnset({ label, messages: messages.map(itemEntry) });
}

function noteEntry({ on, after, text }: Note): object {
  return omitUnset({ on: on.length === 1 ? on[0] : on, after, text });
}
