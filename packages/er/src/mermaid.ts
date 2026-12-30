import { alternativeText } from '@gravionlabs/cartouche-drawing';
import { accessibility, text, mermaidAnnotations } from '@gravionlabs/cartouche-drawing/mermaid';
import type { Direction } from '@gravionlabs/cartouche-format';
import { erDiagramNameOf } from './annotations';
import { describeErDiagram } from './describe';
import type { Attribute, Cardinality, Entity, ErDiagram, Relationship } from './model';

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

const DIRECTIONS: Record<Direction, string> = {
  'top-bottom': 'TB',
  'bottom-top': 'BT',
  'left-right': 'LR',
  'right-left': 'RL',
};

/** The type of an attribute that has none; Mermaid needs one. */
export const NO_TYPE = 'any';

/** What a type or name of an attribute cannot have, each replaced by `_`. */
const REFUSED = /[^\p{L}\p{M}\p{N}_\-()[\].,]|[\x80-\xbf]/gu;

/** What a value and the word that stands for it have in common, for the reader. */
export const safeWordKey = (value: string): string =>
  value.replace(REFUSED, '').replaceAll('_', '');

/**
 * The diagram as a Mermaid `erDiagram`. An entity is named by its name where Mermaid takes it as a
 * name and no other entity has it; else it is named `e0`, `e1`, … and labelled with its name.
 *
 * A type or name of an attribute that Mermaid does not accept is written with `_` in place of what it
 * refuses, and the real one is in the comment of the attribute. An attribute without a type has the
 * type `any`; a type that is `any` is in the comment too. The description of an entity is a
 * `%%` comment above it.
 *
 * The name of the diagram is its `accTitle`; the description and a sentence on what is drawn are its
 * `accDescr`.
 *
 * Mermaid cannot express, or this text leaves out:
 *
 * - the ids of elements
 * - positions, the bends of relationships, spacing and colors
 * - that an attribute is optional
 * - a relationship whose `from` or `to` names no entity, which would otherwise invent one
 * - line breaks and control characters within a name or text
 */
export function renderErDiagramMermaid(diagram: ErDiagram): string {
  const lines = ['erDiagram'];
  if (diagram.direction) lines.push(`  direction ${DIRECTIONS[diagram.direction]}`);

  const names = entityNames(diagram.entities);
  diagram.entities.forEach((entity, i) => lines.push(...entityLines(entity, names.aliases[i]!)));
  for (const relationship of diagram.relationships) {
    const from = names.byId.get(relationship.from);
    const to = names.byId.get(relationship.to);
    if (from !== undefined && to !== undefined) {
      lines.push(`  ${relationshipLine(relationship, from, to)}`);
    }
  }

  const alternative = alternativeText(diagram, describeErDiagram(diagram));
  lines.splice(1, 0, ...accessibility(clean(diagram.name), clean(alternative)));
  lines.push(...mermaidAnnotations(diagram.annotations, erDiagramNameOf(diagram)));
  return `${lines.join('\n')}\n`;
}

/** How each entity is declared, and the name by which a relationship refers to it. */
function entityNames(entities: readonly Entity[]) {
  const uses = new Map<string, number>();
  for (const { name } of entities) uses.set(name, (uses.get(name) ?? 0) + 1);
  const plain = (name: string) => isEntityName(name) && uses.get(name) === 1;
  const taken = new Set(entities.map(({ name }) => name).filter(plain));

  const byId = new Map<string, string>();
  let next = 0;
  const aliases = entities.map(({ id, name }) => {
    if (plain(name)) {
      byId.set(id, name);
      return name;
    }
    while (taken.has(`e${next}`)) next += 1;
    const safe = `e${next++}`;
    byId.set(id, safe);
    const label = clean(name);
    return label ? `${safe}["${text(label)}"]` : safe;
  });
  return { aliases, byId };
}

/**
 * Whether Mermaid takes the name as it is. It reads some words at the start of a name as a keyword,
 * a name ending in `direction` together with the next line, and `_` at an end as Markdown.
 */
function isEntityName(name: string): boolean {
  return (
    /^\p{L}(?:[\p{L}\p{M}\p{N}_]*[\p{L}\p{M}\p{N}])?$/u.test(name) &&
    !/[\x80-\xbf]/.test(name) &&
    !/^(?:one|only|zero|many|optionally|to|u|style|classDef|class|subgraph|end|erDiagram|accTitle|accDescr)\b/i.test(
      name,
    ) &&
    !/direction$/i.test(name)
  );
}

function entityLines(entity: Entity, declaration: string): string[] {
  const description = clean(entity.description ?? '')
    // `%%{` is a directive to Mermaid, even within a comment.
    .replace(/%(?=%)/g, '% ')
    .trim();
  const comment = description ? [`  %% ${description}`] : [];
  if (entity.attributes.length === 0) return [...comment, `  ${declaration}`];
  return [
    ...comment,
    `  ${declaration} {`,
    ...entity.attributes.map((attribute) => `    ${attributeLine(attribute)}`),
    '  }',
  ];
}

function attributeLine({ name, type, key, foreign, unique }: Attribute): string {
  const safeType = type ? word(type) : NO_TYPE;
  const safeName = word(name);
  const keys = [key && 'PK', foreign && 'FK', unique && 'UK'].filter(Boolean).join(', ');
  const real = [
    safeName !== name && clean(name) && `name: ${clean(name)}`,
    type && (safeType !== type || type === NO_TYPE) && clean(type) && `type: ${clean(type)}`,
  ]
    .filter(Boolean)
    .join(', ');
  return [safeType, safeName, keys, real && `"${text(real)}"`].filter(Boolean).join(' ');
}

/**
 * A type or name of an attribute as Mermaid takes it: a letter or `_`, then also digits and
 * `- ( ) [ ] . ,`. `PK`, `FK` and `UK` at the start would be read as a key.
 */
function word(value: string): string {
  const safe = value.replace(REFUSED, '_').replace(/^(?![\p{L}_])/u, '_');
  return /^(?:PK|FK|UK)\b/i.test(safe) ? `_${safe}` : safe;
}

function relationshipLine(
  { label, identifying, cardinality }: Relationship,
  from: string,
  to: string,
): string {
  const line = `${LEFT[cardinality.from]}${identifying ? '--' : '..'}${RIGHT[cardinality.to]}`;
  // Mermaid wants a label; it may be empty.
  return `${from} ${line} ${to} : "${text(clean(label ?? ''))}"`;
}

/** On one line and without control characters, some of which Mermaid refuses within quotes. */
function clean(value: string): string {
  return value.replace(/\s+/g, ' ').replace(/\p{Cc}/gu, '');
}
