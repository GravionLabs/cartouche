import { escape, heading, table } from '@gravionlabs/cartouche-drawing/markdown';
import type { ExportOptions } from '@gravionlabs/cartouche-format';
import { describeSequenceDiagram } from './describe';
import { isFragment, isRef, type SequenceDiagram, type SequenceItem } from './model';

/**
 * A documentation page of the diagram: its name and description, the picture, a table of the messages
 * in their order and one of the notes.
 *
 * The picture is referred to as `<baseName>.svg`, next to the page. This function and the Markdown
 * exporter do not write that file; whoever wants the picture has to draw it there.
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
  const numbers = new Map<string, number>();
  const walk = (items: readonly SequenceItem[], within: readonly string[]): void => {
    for (const item of items) {
      if (!isFragment(item)) {
        const number = rows.length + 1;
        numbers.set(item.id, number);
        if (isRef(item)) {
          // Over its participants; it goes from nobody to nobody.
          const file = item.file === undefined ? '' : ` (${escape(item.file)})`;
          rows.push([
            String(number),
            item.over.map(named).join(', '),
            '',
            `${escape(item.ref)}${file}`,
            'ref',
            within.join(' › '),
          ]);
          continue;
        }
        rows.push([
          String(number),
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
    const number = numbers.get(id);
    return number === undefined ? `${escape(id)} (unknown)` : String(number);
  };

  return `${[
    ...heading(diagram, baseName, describeSequenceDiagram(diagram)),
    '## Messages',
    table(['#', 'From', 'To', 'Message', 'Kind', 'Fragment'], rows),
    '## Notes',
    table(
      ['On', 'After message', 'Note'],
      (diagram.notes ?? []).map((n) => [named(n.on), after(n.after), escape(n.text)]),
    ),
  ].join('\n\n')}\n`;
}
