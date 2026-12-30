import {
  annotationSection,
  escape,
  heading,
  table,
  withLineNames,
} from '@gravionlabs/cartouche-drawing/markdown';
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
  const names = withLineNames(
    diagram.states.map((state) => [state.id, plainLabel(state)] as const),
    diagram.transitions,
  );
  blocks.push(...annotationSection(diagram.annotations, names));
  return `${blocks.join('\n\n')}\n`;
}

/** The name; a pseudostate is marked with its type, and needs none. */
function label({ type, name }: State): string {
  if (type === 'state') return escape(name ?? '');
  return name ? `${escape(name)} (${type})` : `(${type})`;
}

/** As `label`, unescaped: the section of the annotations escapes its names itself. */
function plainLabel({ type, name }: State): string {
  if (type === 'state') return name ?? '';
  return name ? `${name} (${type})` : `(${type})`;
}
