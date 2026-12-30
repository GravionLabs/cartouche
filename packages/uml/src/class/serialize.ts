import {
  type Point,
  annotationEntries,
  omitUnset,
  roundPoint,
  writeJson,
  writeYaml,
} from '@gravionlabs/cartouche-format';
import type { Attribute, Class, ClassDiagram, Method, Package, Relation } from './model';

/**
 * The file of a class diagram, the same bytes for the same model (ADR 0002, rules 9 and 10). The
 * keys of each mapping are built here in the order of `FIELDS`.
 */
export function serializeClassDiagram(diagram: ClassDiagram): string {
  return writeYaml(documentEntry(diagram));
}

/** The JSON copy of a class diagram, with the fields of the file (ADR 0005). */
export function serializeClassDiagramJson(diagram: ClassDiagram): string {
  return writeJson(documentEntry(diagram));
}

function documentEntry(diagram: ClassDiagram): object {
  const { kind, version, name, description, direction, spacing } = diagram;
  return omitUnset({
    kind,
    version,
    name,
    description,
    direction,
    spacing,
    packages: diagram.packages.map(packageEntry),
    classes: diagram.classes.map(classEntry),
    relations: diagram.relations.map(relationEntry),
    annotations: annotationEntries(diagram),
  });
}

function packageEntry(p: Package): object {
  const { id, name, parent, layer, description, position, size } = p;
  return omitUnset({
    id,
    name,
    parent,
    layer,
    description,
    position: position && pointEntry(position),
    size: size && { width: Math.round(size.width) + 0, height: Math.round(size.height) + 0 },
  });
}

function classEntry(c: Class): object {
  return omitUnset({
    id: c.id,
    name: c.name,
    package: c.package,
    stereotype: c.stereotype,
    abstract: c.abstract || undefined,
    values: c.values?.length ? c.values : undefined,
    attributes: c.attributes.map(attributeEntry),
    methods: c.methods.map(methodEntry),
    notes: c.notes,
    color: c.color,
    position: c.position && pointEntry(c.position),
  });
}

function attributeEntry({ visibility, static: shared, name, type }: Attribute): object {
  return omitUnset({ visibility, static: shared || undefined, name, type });
}

function methodEntry(method: Method): object {
  const { visibility, static: shared, abstract, name, params, returns } = method;
  return omitUnset({
    visibility,
    static: shared || undefined,
    abstract: abstract || undefined,
    name,
    params,
    returns,
  });
}

function relationEntry(relation: Relation): object {
  const { id, kind, from, to, navigable, label, multiplicity, bends } = relation;
  return omitUnset({
    id,
    kind,
    from,
    to,
    navigable,
    label,
    multiplicity: multiplicity && omitUnset({ from: multiplicity.from, to: multiplicity.to }),
    bends: bends?.length ? bends.map(pointEntry) : undefined,
  });
}

function pointEntry(point: Point): Point {
  const { x, y } = roundPoint(point);
  return { x, y };
}
