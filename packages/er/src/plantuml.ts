import { comment, frame, text, plantUmlAnnotations } from '@gravionlabs/cartouche-drawing/plantuml';
import type { Direction } from '@gravionlabs/cartouche-format';
import { erDiagramNameOf } from './annotations';
import type { Attribute, Cardinality, Entity, ErDiagram, Relationship } from './model';
import { attributeParts } from './size';

/** The mark at the left end of a line, next to `from`, and at the right end, next to `to`. */
const LEFT: Record<Cardinality, string> = {
  one: '||',
  'zero-or-one': '|o',
  many: '}|',
  'zero-or-many': '}o',
};
const RIGHT: Record<Cardinality, string> = {
  one: '||',
  'zero-or-one': 'o|',
  many: '|{',
  'zero-or-many': 'o{',
};

/** PlantUML lays out downwards or to the right only. */
const DIRECTIONS: Record<Direction, string> = {
  'top-bottom': 'top to bottom direction',
  'bottom-top': 'top to bottom direction',
  'left-right': 'left to right direction',
  'right-left': 'left to right direction',
};

/**
 * The diagram as PlantUML text between `@startuml` and `@enduml`, with the name as title. Entities are
 * named `e0`, `e1`, … in the text and labelled with their names. The attributes of the primary key
 * stand above the others; each has `<<PK>>`, `<<FK>>` and `<<UK>>` behind it as they hold, and `*`
 * before it unless it is optional. A relationship is a line in crow's foot notation, solid when it
 * identifies and dotted when not.
 *
 * PlantUML cannot show the following, which is written as a comment:
 *
 * - the description of the diagram
 * - the description of an entity
 * - the directions `bottom-top` and `right-left`; the layout goes down or to the right instead
 * - a relationship whose `from` or `to` names no entity, which would otherwise invent one
 *
 * Left out without a comment are what only Cartouche uses: ids, positions, the bends of relationships
 * and spacing, and the colors, as the text has no styles. Line breaks within a name or text become spaces.
 */
export function renderErDiagramPlantUml(diagram: ErDiagram): string {
  const lines: string[] = [];
  if (diagram.description) lines.push(comment(`description: ${diagram.description}`));
  const { direction } = diagram;
  if (direction === 'bottom-top' || direction === 'right-left') {
    lines.push(comment(`direction: ${direction}`));
  }
  if (direction) lines.push(DIRECTIONS[direction]);

  const aliases = new Map<string, string>();
  diagram.entities.forEach((entity, i) => {
    const alias = `e${i}`;
    aliases.set(entity.id, alias);
    if (entity.description) {
      lines.push(comment(`description of ${alias}: ${entity.description}`));
    }
    lines.push(...entityLines(entity, alias));
  });

  for (const relationship of diagram.relationships) {
    const from = aliases.get(relationship.from);
    const to = aliases.get(relationship.to);
    if (from === undefined || to === undefined) {
      lines.push(
        comment(`relationship from ${relationship.from} to ${relationship.to}: unknown entity`),
      );
      continue;
    }
    lines.push(relationshipLine(relationship, from, to));
  }
  lines.push(...plantUmlAnnotations(diagram.annotations, erDiagramNameOf(diagram)));
  return frame(diagram.name, lines);
}

function entityLines(entity: Entity, alias: string): string[] {
  const head = `entity "${entityName(entity.name)}" as ${alias}`;
  const body = attributeParts(entity).flatMap((part, i) => [
    ...(i > 0 ? ['--'] : []),
    ...part.map(attributeLine),
  ]);
  if (body.length === 0) return [head];
  return [`${head} {`, ...body.map((line) => `  ${line}`), '}'];
}

/**
 * PlantUML takes a `<…>` at the end of the name of an entity for a generic parameter and shows it in a
 * box of its own, which cuts a code in two. A space after it prevents that.
 */
function entityName(name: string): string {
  const written = text(name);
  return written.endsWith('>') ? `${written} ` : written;
}

/** `{field}` keeps a type such as `varchar(255)` from being read as a method. */
function attributeLine({ name, type, key, foreign, unique, optional }: Attribute): string {
  const keys = [key && '<<PK>>', foreign && '<<FK>>', unique && '<<UK>>'].filter(Boolean);
  const written = [`${text(name)}${type && ` : ${text(type)}`}`, ...keys].join(' ');
  return `{field} ${optional ? '' : '* '}${written}`;
}

function relationshipLine(
  { label, identifying, cardinality }: Relationship,
  from: string,
  to: string,
): string {
  const line = `${LEFT[cardinality.from]}${identifying ? '--' : '..'}${RIGHT[cardinality.to]}`;
  const written = `${from} ${line} ${to}`;
  return label ? `${written} : ${text(label)}` : written;
}
