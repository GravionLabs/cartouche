import {
  annotationSection,
  escape,
  heading,
  table,
  withLineNames,
} from '@gravionlabs/cartouche-drawing/markdown';
import type { ExportOptions } from '@gravionlabs/cartouche-format';
import { describeClassDiagram } from './describe';
import type { Attribute, ClassDiagram, Method } from './model';

/**
 * A documentation page of the diagram: its name and description, the picture, a table of the classes
 * and one of the relations. If a package lies in another, a table of the packages comes first.
 *
 * The picture is referred to as `<baseName>.svg`, next to the page. This function and the Markdown
 * exporter do not write that file; whoever wants the picture has to draw it there.
 *
 * A relation to an unknown class, or a class or package in an unknown package, shows the id marked as unknown.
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

  const blocks = heading(diagram, baseName, describeClassDiagram(diagram));

  if (diagram.packages.some((p) => p.parent !== undefined)) {
    blocks.push('## Packages');
    blocks.push(
      table(
        ['Package', 'Lies in'],
        diagram.packages.map((p) => [
          escape(p.name),
          p.parent === undefined ? '' : named(packageNames, p.parent),
        ]),
      ),
    );
  }

  // A column only for a diagram that has something to put in it.
  const withValues = diagram.classes.some((c) => c.values?.length);
  const valueCells = (cells: string) => (withValues ? [cells] : []);

  blocks.push('## Classes');
  blocks.push(
    table(
      ['Class', 'Package', 'Stereotype', ...valueCells('Values'), 'Attributes', 'Methods', 'Notes'],
      diagram.classes.map((c) => [
        c.abstract ? `${escape(c.name)} (abstract)` : escape(c.name),
        c.package === undefined ? '' : named(packageNames, c.package),
        escape(c.stereotype ?? ''),
        ...valueCells((c.values ?? []).map(escape).join('<br>')),
        c.attributes.map(attribute).join('<br>'),
        c.methods.map(method).join('<br>'),
        (c.notes ?? []).map(escape).join('<br>'),
      ]),
    ),
  );

  const withNavigable = diagram.relations.some((r) => r.navigable);
  const navigableCells = (cell: string) => (withNavigable ? [cell] : []);

  blocks.push('## Relations');
  blocks.push(
    table(
      [
        'From',
        'Relation',
        'To',
        ...navigableCells('Navigable'),
        'Label',
        'From multiplicity',
        'To multiplicity',
      ],
      diagram.relations.map((r) => [
        named(classNames, r.from),
        r.kind,
        named(classNames, r.to),
        ...navigableCells(r.navigable ?? ''),
        escape(r.label ?? ''),
        escape(r.multiplicity?.from ?? ''),
        escape(r.multiplicity?.to ?? ''),
      ]),
    ),
  );
  const names = withLineNames([...packageNames, ...classNames], diagram.relations, (r) => r.label);
  blocks.push(...annotationSection(diagram.annotations, names));
  return `${blocks.join('\n\n')}\n`;
}

function attribute(value: Attribute): string {
  const { visibility, name, type } = value;
  return `${escape(visibility)} ${escape(name)}${type && `: ${escape(type)}`}${marks(value.static)}`;
}

function method(value: Method): string {
  const { visibility, name, params, returns } = value;
  return `${escape(visibility)} ${escape(name)}(${escape(params)})${returns && `: ${escape(returns)}`}${marks(value.static, value.abstract)}`;
}

/** ` (static)`, ` (abstract)`, both or nothing, as `(abstract)` follows a class. */
function marks(isStatic?: boolean, isAbstract?: boolean): string {
  const words = [isStatic && 'static', isAbstract && 'abstract'].filter(Boolean);
  return words.length > 0 ? ` (${words.join(', ')})` : '';
}
