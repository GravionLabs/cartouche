// What can be picked in a drawing, from `layout` and `pathOf` of its kind.

import type { DiagramKind, DocumentPath, Point, Rect } from '@gravionlabs/cartouche-format';
import { COMPONENT_RELATION_KINDS } from '@gravionlabs/cartouche-uml';

export interface PickableElement {
  readonly id: string;
  /** Its place in the file. */
  readonly path: DocumentPath;
  /** Its value in the model of its kind. */
  readonly value: unknown;
  /** For screen readers. */
  readonly label: string;
  readonly rect: Rect;
  /** Set for what is drawn as a line. */
  readonly line?: readonly Point[];
}

/**
 * The elements of a model, from back to front: larger ones first, so that what lies inside them can
 * be picked, and lines last.
 */
export function pickableElements(
  kind: DiagramKind<unknown>,
  model: unknown,
  lines: ReadonlyMap<string, readonly Point[]>,
): PickableElement[] {
  const valueAt = (path: DocumentPath) =>
    path.reduce<unknown>(
      (value, step) => (value as Record<string | number, unknown> | undefined)?.[step],
      model,
    );
  const nameOf = (id: unknown): string => {
    if (typeof id !== 'string') return '';
    const path = kind.pathOf(model, id);
    return path ? text((valueAt(path) as Record<string, unknown> | undefined)?.['name']) || id : id;
  };

  const found = [...kind.layout(model).elements].flatMap(([id, rect]): PickableElement[] => {
    const path = kind.pathOf(model, id);
    if (!path) return [];
    const value = valueAt(path);
    const line = lines.get(id);
    return [{ id, path, value, label: labelOf(id, path, value, nameOf), rect, line }];
  });
  const area = ({ rect }: PickableElement) => rect.width * rect.height;
  return found.sort((a, b) => Number(!!a.line) - Number(!!b.line) || area(b) - area(a));
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** `class Order`, `relation from Order to Item`: the list the element is in, and what it says. */
function labelOf(
  id: string,
  path: DocumentPath,
  value: unknown,
  nameOf: (id: unknown) => string,
): string {
  const fields = (value ?? {}) as Record<string, unknown>;
  const list = [...path].reverse().find((step) => typeof step === 'string') ?? 'element';
  const type = fields['fragment']
    ? 'fragment'
    : (typeOf(list, fields) ?? list.replace(/ies$/, 'y').replace(/(ss)es$|s$/, '$1'));
  const guard = text(fields['guard']);
  const action = text(fields['action']);
  // The last three are those of a transition, as its label in the drawing says them.
  const own = [
    ...[fields['fragment'], fields['name'], fields['label'], fields['text']].map(text),
    text(fields['trigger']),
    guard && `[${guard}]`,
    action && `/ ${action}`,
  ]
    .filter(Boolean)
    .join(' ');
  const ends =
    fields['from'] === undefined ? '' : `from ${nameOf(fields['from'])} to ${nameOf(fields['to'])}`;
  return [type, own, ends].filter(Boolean).join(' ') + (own || ends ? '' : ` ${id}`);
}

/**
 * What a list of mixed things holds: the elements of a component diagram are told apart by their
 * type, and its relations by their kind, without which two of the same ends would sound alike.
 */
function typeOf(list: string, { type, kind }: Record<string, unknown>): string | undefined {
  if (list === 'elements') return text(type) || undefined;
  const ofComponents = (COMPONENT_RELATION_KINDS as readonly unknown[]).includes(kind);
  return list === 'relations' && ofComponents ? `${text(kind)} relation` : undefined;
}
