import { escape, heading, table } from '@gravionlabs/cartouche-drawing/markdown';
import type { ExportOptions } from '@gravionlabs/cartouche-format';
import { describeStateDiagram } from './describe';
import type { State, StateDiagram } from './model';

/**
 * A documentation page of the diagram: its name and description, the picture, a table of the states
 * and one of the transitions.
 *
 * The picture is referred to as `<baseName>.svg`, next to the page. This function and the Markdown
 * exporter do not write that file; whoever wants the picture has to draw it there.
 *
 * A transition to an unknown state, or a state in an unknown state, shows the id marked as unknown.
 */
export function renderStateDiagramMarkdown(
  diagram: StateDiagram,
  { baseName }: ExportOptions,
): string {
  const byId = new Map(diagram.states.map((state) => [state.id, state]));
  const named = (id: string) => {
    const state = byId.get(id);
    return state ? label(state) : `${escape(id)} (unknown)`;
  };

  const blocks = heading(diagram, baseName, describeStateDiagram(diagram));

  blocks.push('## States');
  blocks.push(
    table(
      ['State', 'Lies in', 'Entry', 'Do', 'Exit', 'Description'],
      diagram.states.map((state) => [
        label(state),
        state.parent === undefined ? '' : named(state.parent),
        escape(state.entry ?? ''),
        escape(state.do ?? ''),
        escape(state.exit ?? ''),
        escape(state.description ?? ''),
      ]),
    ),
  );

  blocks.push('## Transitions');
  blocks.push(
    table(
      ['From', 'To', 'Trigger', 'Guard', 'Action'],
      diagram.transitions.map((t) => [
        named(t.from),
        named(t.to),
        escape(t.trigger ?? ''),
        escape(t.guard ?? ''),
        escape(t.action ?? ''),
      ]),
    ),
  );
  return `${blocks.join('\n\n')}\n`;
}

/** The name; an initial or final state is marked as such, and needs none. */
function label({ type, name }: State): string {
  if (type === 'state') return escape(name ?? '');
  return name ? `${escape(name)} (${type})` : `(${type})`;
}
