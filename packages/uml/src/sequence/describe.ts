import { count, sentence } from '@gravionlabs/cartouche-drawing';
import { sequenceElements } from './elements';
import { layoutSequenceDiagram } from './layout';
import { messageIds, type SequenceDiagram } from './model';

/**
 * What the picture of the diagram shows, in one sentence. As in the SVG, what has no place in the
 * layout, such as a message to an unknown participant, is not there. Notes are not counted.
 */
export function describeSequenceDiagram(diagram: SequenceDiagram): string {
  const { elements } = layoutSequenceDiagram(diagram);
  const drawn = sequenceElements(diagram).filter(({ elementId }) => elements.has(elementId));
  const participants = drawn.filter(({ path }) => path[0] === 'participants').length;
  // A fragment has no id and is named by its path; a message is what else stands among the messages.
  const ids = new Set(messageIds(diagram.messages));
  const inMessages = drawn.filter(({ path }) => path[0] === 'messages');
  const messages = inMessages.filter(({ elementId }) => ids.has(elementId)).length;
  return (
    sentence(
      [count(participants, 'participant'), count(messages, 'message')],
      count(inMessages.length - messages, 'fragment'),
    ) ?? 'An empty sequence diagram.'
  );
}
