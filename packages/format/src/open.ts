import { DiagramFormatError } from './errors';
import type { DiagramKind } from './kind';
import { readYaml } from './read';
import type { KindRegistry } from './registry';

export interface OpenedDocument {
  readonly kind: DiagramKind<unknown>;
  /** Made by `kind`, and only to be given back to it. */
  readonly model: unknown;
  readonly notes: readonly string[];
}

/**
 * The id of the registered kind of a text, from its field `kind` alone; no model is built. A text
 * without the field belongs to the kind that claims it (ADR 0002, rules 4 and 5).
 *
 * @throws DiagramFormatError
 */
export function readDocumentKind(text: string, registry: KindRegistry): string {
  return kindOf(text, registry).id;
}

/**
 * The only way from a text to a model (ADR 0003).
 *
 * @throws DiagramFormatError
 */
export function openDocument(text: string, registry: KindRegistry): OpenedDocument {
  const kind = kindOf(text, registry);
  const { model, notes } = kind.parse(text);
  return { kind, model, notes };
}

function kindOf(text: string, registry: KindRegistry): DiagramKind<unknown> {
  const document = readYaml(text);
  const known = `Known kinds: ${names(registry.all())}.`;
  if (typeof document !== 'object' || document === null || Array.isArray(document)) {
    throw new DiagramFormatError(`The file is not a diagram: it has no field "kind". ${known}`);
  }

  if (Object.hasOwn(document, 'kind')) {
    const { kind: id } = document as { kind: unknown };
    if (typeof id !== 'string') {
      throw new DiagramFormatError(`The field "kind" must be text. ${known}`, ['kind']);
    }
    const kind = registry.get(id);
    if (!kind) throw new DiagramFormatError(`Unknown kind "${id}". ${known}`, ['kind']);
    return kind;
  }

  const claiming = registry.all().filter((kind) => kind.claims?.(document));
  if (claiming.length > 1) {
    throw new DiagramFormatError(
      `The file has no field "kind" and more than one kind claims it: ${names(claiming)}. ${known}`,
    );
  }
  const [kind] = claiming;
  if (!kind) throw new DiagramFormatError(`The field "kind" is missing. ${known}`);
  return kind;
}

function names(kinds: readonly DiagramKind<unknown>[]): string {
  return kinds.map(({ id }) => id).join(', ') || 'none';
}
