import { annotationSection, escape, heading, table } from '@gravionlabs/cartouche-drawing/markdown';
import type { ExportOptions } from '@gravionlabs/cartouche-format';
import { describeSequenceDiagram } from './describe';
import { isFragment, isRef, type SequenceDiagram, type SequenceItem } from './model';
import { messageNumbers } from './numbers';

/**
 * A documentation page of the diagram: its name and description, the picture, a table of the messages
 * in their order and one of the notes. A diagram with groups of participants has a table of them first.
 *
 * The picture is referred to as `<baseName>.svg`, next to the page. This function and the Markdown
 * exporter do not write that file; whoever wants the picture has to draw it there.
 *
 * With `numbered` the column `#` holds the numbers of the messages, as the picture does: a reference
 * has none, and a note that follows one names its text. Without it each row has its place.
 *
 * An unknown participant or message shows the id marked as unknown.
 */
export function renderSequenceDiagramMarkdown(
  diagram: SequenceDiagram,
  { baseName }: ExportOptions,
): string {
  const names = new Map(diagram.participants.map(({ id, name }) => [id, name]));
  const named = (id: string) => {
    const name = names.get(id);
    return name === undefined ? `${escape(id)} (unknown)` : escape(name);
  };

  const rows: string[][] = [];
  /** What a note that follows an entry says of it. */
  const places = new Map<string, string>();
  /** The names that notes and frames show: of a message its text, or else its number. */
  const annotatable = new Map(
    [...diagram.participants, ...(diagram.groups ?? [])].map(({ id, name }) => [id, name]),
  );
  const numbers = messageNumbers(diagram);
  const walk = (items: readonly SequenceItem[], within: readonly string[]): void => {
    for (const item of items) {
      if (!isFragment(item)) {
        const number = diagram.numbered
          ? String(numbers.get(item.id) ?? '')
          : String(rows.length + 1);
        places.set(item.id, number || escape(isRef(item) ? item.ref : item.id));
        annotatable.set(item.id, isRef(item) ? item.ref : item.text?.trim() || `message ${number}`);
        if (isRef(item)) {
          // Over its participants; it goes from nobody to nobody.
          const file = item.file === undefined ? '' : ` (${escape(item.file)})`;
          rows.push([
            number,
            item.over.map(named).join(', '),
            '',
            `${escape(item.ref)}${file}`,
            'ref',
            within.join(' › '),
          ]);
          continue;
        }
        rows.push([
          number,
          named(item.from),
          named(item.to),
          escape(item.text ?? ''),
          item.activate ? `${item.kind}, activates` : item.kind,
          within.join(' › '),
        ]);
        continue;
      }
      const frame = (word: string, label: string | undefined) =>
        label ? `${word}: ${escape(label)}` : word;
      walk(item.messages, [...within, frame(item.fragment, item.label)]);
      const further = item.fragment === 'critical' ? 'option' : 'else';
      for (const branch of item.else ?? []) {
        walk(branch.messages, [...within, frame(`${item.fragment} ${further}`, branch.label)]);
      }
    }
  };
  walk(diagram.messages, []);

  const after = (id: string | undefined) => {
    if (id === undefined) return '';
    return places.get(id) ?? `${escape(id)} (unknown)`;
  };

  // Only for a diagram with groups, so that the page of one without stays as it was.
  const groups = diagram.groups?.length
    ? [
        '## Groups',
        table(
          ['Group', 'Participants'],
          diagram.groups.map(({ name, participants }) => [
            escape(name),
            participants.map(named).join(', '),
          ]),
        ),
      ]
    : [];

  return `${[
    ...heading(diagram, baseName, describeSequenceDiagram(diagram)),
    ...groups,
    '## Messages',
    table(['#', 'From', 'To', 'Message', 'Kind', 'Fragment'], rows),
    '## Notes',
    table(
      ['On', 'After message', 'Note'],
      (diagram.notes ?? []).map((n) => [
        n.on.map(named).join(', '),
        after(n.after),
        escape(n.text),
      ]),
    ),
    ...annotationSection(diagram.annotations, annotatable),
  ].join('\n\n')}\n`;
}
