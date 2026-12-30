// What can be picked in a drawing, from `layout` and `pathOf` of its kind.

import type { DiagramKind, DocumentPath, Point, Rect } from '@gravionlabs/cartouche-format';
import { mindMapViewKind } from '@gravionlabs/cartouche-mindmap';
import {
  componentDiagramKind,
  deploymentDiagramViewKind,
  useCaseDiagramKind,
} from '@gravionlabs/cartouche-uml';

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
 * be picked, then lines. Frames lie behind all of them and notes over them, as in the drawing.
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
    if (!path) return id;
    const value = valueAt(path) as Record<string, unknown> | undefined;
    // What has no name, such as a node of a flowchart, is known by its text.
    return text(value?.['name']) || text(value?.['text']) || id;
  };

  const { elements, annotations } = kind.layout(model);
  const found = [...elements].flatMap(([id, rect]): PickableElement[] => {
    const path = kind.pathOf(model, id);
    if (!path) return [];
    const value = valueAt(path);
    const line = lines.get(id);
    return [{ id, path, value, label: labelOf(kind.id, id, path, value, nameOf), rect, line }];
  });
  const area = ({ rect }: PickableElement) => rect.width * rect.height;
  /** As they are drawn: frames behind everything, notes over it. */
  const rank = ({ id, line }: PickableElement) => {
    if (annotations?.frames.has(id)) return 0;
    if (annotations?.notes.has(id)) return 3;
    return line ? 2 : 1;
  };
  return found.sort((a, b) => rank(a) - rank(b) || area(b) - area(a));
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** `class Order`, `relation from Order to Item`: the list the element is in, and what it says. */
function labelOf(
  diagramKind: string,
  id: string,
  path: DocumentPath,
  value: unknown,
  nameOf: (id: unknown) => string,
): string {
  const fields = (value ?? {}) as Record<string, unknown>;
  const list = [...path].reverse().find((step) => typeof step === 'string') ?? 'element';
  const type = fields['fragment']
    ? 'fragment'
    : (typeOf(diagramKind, list, fields) ?? list.replace(/ies$/, 'y').replace(/(ss)es$|s$/, '$1'));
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
 * What a list of mixed things holds: the elements of a component, use case or deployment diagram are
 * told apart by their type, and their relations by their kind, without which two of the same ends would sound
 * alike. The relations of other diagrams have some of the same kinds, so the diagram decides.
 */
function typeOf(
  diagramKind: string,
  list: string,
  { type, kind }: Record<string, unknown>,
): string | undefined {
  // The path of a node of a mind map ends in `children`, which is no word for one node.
  if (diagramKind === mindMapViewKind.id) return list === 'root' ? 'root' : 'node';
  if (list === 'annotations') return text(type) || undefined;
  // `use-case` is read as two words.
  if (list === 'elements') return text(type).replaceAll('-', ' ') || undefined;
  const mixed = [
    componentDiagramKind.id,
    useCaseDiagramKind.id,
    deploymentDiagramViewKind.id,
  ].includes(diagramKind);
  return list === 'relations' && mixed ? `${text(kind)} relation` : undefined;
}
