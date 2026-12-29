import type { DocumentPath, Finding } from '@gravionlabs/cartouche-format';
import type { ErDiagram } from './model';

export type ErFindingCode =
  | 'unknown-entity'
  | 'duplicate-attribute-name'
  | 'entity-without-key'
  | 'entity-without-relationship'
  | 'optional-key'
  | 'duplicate-entity-name'
  | 'duplicate-relationship';

export interface ErFinding extends Finding<ErFindingCode> {
  /** The id of the relationship or entity the finding is about; for an attribute, of its entity. */
  readonly elementId: string;
  /** The value in the document the finding is about. */
  readonly path: DocumentPath;
}

/**
 * The mistakes of an entity-relationship diagram that can be read; docs/specs/er-diagram-format.md
 * lists the rules. Relationships come first, then entities.
 */
export function validateErDiagram(diagram: ErDiagram): readonly ErFinding[] {
  const known = new Set(diagram.entities.map((e) => e.id));
  const findings: ErFinding[] = [];
  /** The ids that a relationship names. */
  const related = new Set<string>();
  /** The ends and labels of the relationships seen so far. */
  const between = new Set<string>();

  diagram.relationships.forEach((relationship, i) => {
    for (const end of ['from', 'to'] as const) {
      const id = relationship[end];
      related.add(id);
      if (known.has(id)) continue;
      findings.push({
        severity: 'error',
        code: 'unknown-entity',
        message: `The relationship "${relationship.id}" refers to the unknown entity "${id}" in "${end}"`,
        elementId: relationship.id,
        path: ['relationships', i, end],
      });
    }
    // A relationship is a line without a direction, so its ends count in either order.
    const ends = [relationship.from, relationship.to].sort();
    const key = JSON.stringify([...ends, relationship.label ?? null]);
    if (between.has(key)) {
      findings.push({
        severity: 'warning',
        code: 'duplicate-relationship',
        message: `The relationship "${relationship.id}" has the same ends and label as another one`,
        elementId: relationship.id,
        path: ['relationships', i],
      });
    }
    between.add(key);
  });

  const names = new Set<string>();
  diagram.entities.forEach((entity, i) => {
    const { id: elementId, name } = entity;
    if (names.has(name)) {
      findings.push({
        severity: 'warning',
        code: 'duplicate-entity-name',
        message: `More than one entity is named "${name}"`,
        elementId,
        path: ['entities', i, 'name'],
      });
    }
    names.add(name);

    if (!entity.attributes.some((a) => a.key)) {
      findings.push({
        severity: 'warning',
        code: 'entity-without-key',
        message: `The entity "${name}" has no key attribute`,
        elementId,
        path: ['entities', i],
      });
    }
    if (diagram.relationships.length > 0 && !related.has(elementId)) {
      findings.push({
        severity: 'warning',
        code: 'entity-without-relationship',
        message: `The entity "${name}" has no relationship`,
        elementId,
        path: ['entities', i],
      });
    }

    const attributes = new Set<string>();
    entity.attributes.forEach((attribute, j) => {
      if (attributes.has(attribute.name)) {
        findings.push({
          severity: 'error',
          code: 'duplicate-attribute-name',
          message: `The entity "${name}" has more than one attribute named "${attribute.name}"`,
          elementId,
          path: ['entities', i, 'attributes', j, 'name'],
        });
      }
      attributes.add(attribute.name);
      if (attribute.key && attribute.optional) {
        findings.push({
          severity: 'warning',
          code: 'optional-key',
          message: `The attribute "${attribute.name}" of the entity "${name}" is part of the key and optional`,
          elementId,
          path: ['entities', i, 'attributes', j],
        });
      }
    });
  });

  return findings;
}
