import { count, sentence } from '@gravionlabs/cartouche-drawing';
import { sequenceElements } from './elements';
import { layoutSequenceDiagram } from './layout';
import { allEntries } from './edits';
import { isRef, type SequenceDiagram } from './model';

/**
 * What the picture of the diagram shows, in one sentence. As in the SVG, what has no place in the
 * layout, such as a message to an unknown participant, is not there. Notes are not counted.
 */
export function describeSequenceDiagram(diagram: SequenceDiagram): string {
  const { elements } = layoutSequenceDiagram(diagram);
  const drawn = sequenceElements(diagram).filter(({ elementId }) => elements.has(elementId));
  const participants = drawn.filter(({ path }) => path[0] === 'participants').length;
  // A fragment has no id and is named by its path; a message is what else stands among the messages.
  const entries = allEntries(diagram.messages);
  const refIds = new Set(entries.filter(isRef).map(({ id }) => id));
  const ids = new Set(entries.map(({ id }) => id));
  const inMessages = drawn.filter(({ path }) => path[0] === 'messages');
  const listed = inMessages.filter(({ elementId }) => ids.has(elementId));
  const refs = listed.filter(({ elementId }) => refIds.has(elementId)).length;
  const parts = [
    count(participants, 'participant'),
    count(listed.length - refs, 'message'),
    count(refs, 'reference'),
  ].filter(Boolean);
  // `a, b and c`: `sentence` puts the `and` before the last.
  return (
    sentence(
      [parts.slice(0, -1).join(', '), parts.at(-1) ?? ''],
      count(inMessages.length - listed.length, 'fragment'),
    ) ?? 'An empty sequence diagram.'
  );
}
