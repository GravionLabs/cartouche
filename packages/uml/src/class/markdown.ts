import type { ExportOptions } from '@gravionlabs/cartouche-format';
import type { Attribute, ClassDiagram, Method } from './model';

/**
 * A documentation page of the diagram: its name and description, the picture, a table of the classes
 * and one of the relations.
 *
 * The picture is referred to as `<baseName>.svg`, next to the page. This function and the Markdown
 * exporter do not write that file; whoever wants the picture has to draw it there.
 *
 * A relation to an unknown class, or a class in an unknown package, shows the id marked as unknown.
 */
export function renderClassDiagramMarkdown(
  diagram: ClassDiagram,
  { baseName }: ExportOptions,
): string {
  const classNames = new Map(diagram.classes.map(({ id, name }) => [id, name]));
  const packageNames = new Map(diagram.packages.map(({ id, name }) => [id, name]));
  const named = (names: ReadonlyMap<string, string>, id: string) => {
    const name = names.get(id);
    return name === undefined ? `${escape(id)} (unknown)` : escape(name);
  };

  const blocks = [`# ${escape(diagram.name)}`];
  if (diagram.description) blocks.push(paragraph(diagram.description));
  blocks.push(`![${escape(diagram.name)}](${destination(`${baseName}.svg`)})`);

  blocks.push('## Classes');
  blocks.push(
    table(
      ['Class', 'Package', 'Stereotype', 'Attributes', 'Methods', 'Notes'],
      diagram.classes.map((c) => [
        c.abstract ? `${escape(c.name)} (abstract)` : escape(c.name),
        c.package === undefined ? '' : named(packageNames, c.package),
        escape(c.stereotype ?? ''),
        c.attributes.map(attribute).join('<br>'),
        c.methods.map(method).join('<br>'),
        (c.notes ?? []).map(escape).join('<br>'),
      ]),
    ),
  );

  blocks.push('## Relations');
  blocks.push(
    table(
      ['From', 'Relation', 'To', 'Label', 'From multiplicity', 'To multiplicity'],
      diagram.relations.map((r) => [
        named(classNames, r.from),
        r.kind,
        named(classNames, r.to),
        escape(r.label ?? ''),
        escape(r.multiplicity?.from ?? ''),
        escape(r.multiplicity?.to ?? ''),
      ]),
    ),
  );
  return `${blocks.join('\n\n')}\n`;
}

function attribute({ visibility, name, type }: Attribute): string {
  return `${escape(visibility)} ${escape(name)}${type && `: ${escape(type)}`}`;
}

function method({ visibility, name, params, returns }: Method): string {
  return `${escape(visibility)} ${escape(name)}(${escape(params)})${returns && `: ${escape(returns)}`}`;
}

/** A table of cells that are escaped already, or a sentence when there is no row. */
function table(head: readonly string[], rows: readonly (readonly string[])[]): string {
  if (rows.length === 0) return 'None.';
  const line = (cells: readonly string[]) => `| ${cells.join(' | ')} |`;
  return [line(head), line(head.map(() => ':--')), ...rows.map(line)].join('\n');
}

/** Text on one line that Markdown shows as it is. */
function escape(value: string): string {
  return value.replace(/\s+/g, ' ').replace(/[\\`*_[\]<>&#|~$]/g, '\\$&');
}

/** Text of several lines, none of which starts a list, a rule or a heading. */
function paragraph(value: string): string {
  return value
    .split(/\r?\n/)
    .map((line) =>
      escape(line.trim())
        .replace(/^([-+=])/, '\\$1')
        .replace(/^(\d+)([.)])/, '$1\\$2'),
    )
    .join('\n');
}

/** A relative link: spaces, parentheses and the like would end or break it. */
function destination(file: string): string {
  return encodeURIComponent(file).replace(/[()]/g, (c) => (c === '(' ? '%28' : '%29'));
}
