import { escape, heading, paragraph, table } from '@gravionlabs/cartouche-drawing/markdown';
import type { ExportOptions } from '@gravionlabs/cartouche-format';
import { describeErDiagram } from './describe';
import type { Attribute, Cardinality, Entity, ErDiagram, Relationship } from './model';

const AMOUNTS: Record<Cardinality, string> = {
  one: 'exactly one',
  'zero-or-one': 'zero or one',
  many: 'one or more',
  'zero-or-many': 'zero or more',
};

/**
 * A documentation page of the diagram: its name and description, the picture, a table of the
 * attributes of each entity and the relationships as sentences.
 *
 * The picture is referred to as `<baseName>.svg`, next to the page. This function and the Markdown
 * exporter do not write that file; whoever wants the picture has to draw it there.
 *
 * A relationship to an unknown entity shows the id marked as unknown.
 */
export function renderErDiagramMarkdown(diagram: ErDiagram, { baseName }: ExportOptions): string {
  const names = new Map(diagram.entities.map(({ id, name }) => [id, name]));
  const named = (id: string) => {
    const name = names.get(id);
    return name === undefined ? `${escape(id)} (unknown)` : escape(name);
  };

  const blocks = heading(diagram, baseName, describeErDiagram(diagram));

  blocks.push('## Entities');
  if (diagram.entities.length === 0) blocks.push('None.');
  for (const entity of diagram.entities) blocks.push(...entityBlocks(entity));

  blocks.push('## Relationships');
  blocks.push(
    diagram.relationships.map((r) => `- ${relationshipSentence(r, named)}`).join('\n') || 'None.',
  );
  return `${blocks.join('\n\n')}\n`;
}

function entityBlocks({ name, description, attributes }: Entity): string[] {
  return [
    `### ${escape(name)}`,
    ...(description ? [paragraph(description)] : []),
    table(
      ['Attribute', 'Type', 'Keys', 'Optional'],
      attributes.map((a) => [escape(a.name), escape(a.type), keys(a), a.optional ? 'yes' : '']),
    ),
  ];
}

function keys({ key, foreign, unique }: Attribute): string {
  return [key && 'PK', foreign && 'FK', unique && 'UK'].filter(Boolean).join(', ');
}

function relationshipSentence(
  { from, to, label, identifying, cardinality }: Relationship,
  named: (id: string) => string,
): string {
  const amount = AMOUNTS[cardinality.from];
  const start = `${amount[0]!.toUpperCase()}${amount.slice(1)}`;
  const labeled = label === undefined ? '' : `, labeled “${escape(label)}”`;
  const kind = identifying ? ' (identifying)' : '';
  return `${start} ${named(from)} relates to ${AMOUNTS[cardinality.to]} ${named(to)}${labeled}${kind}.`;
}
