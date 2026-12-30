import { framedIds, partAnnotations } from '@gravionlabs/cartouche-format';
import { sequenceDiagramAnnotations } from './annotations';
import { copySequenceElements } from './clipboard';
import type { SequenceDiagram } from './model';

/**
 * The selected ids with the elements of the selected frames; of a group in a frame its participants,
 * as a group is only copied with them.
 */
export function framedSequenceIds(
  diagram: SequenceDiagram,
  ids: readonly string[],
): readonly string[] {
  const all = framedIds(sequenceDiagramAnnotations, diagram, ids);
  const framed = (diagram.groups ?? []).filter(({ id }) => all.includes(id) && !ids.includes(id));
  return framed.length > 0 ? [...all, ...framed.flatMap(({ participants }) => participants)] : all;
}

/**
 * The part of the diagram that `ids` select, to draw it alone, or `undefined` when they name nothing
 * that is drawn by itself: what a copy takes, with the notes and frames that go with it; see
 * {@link copySequenceElements} and {@link partAnnotations}.
 */
export function sequenceDiagramPart(
  diagram: SequenceDiagram,
  ids: readonly string[],
): SequenceDiagram | undefined {
  const part = copySequenceElements(diagram, framedSequenceIds(diagram, ids));
  if (!part) return undefined;
  const annotations = partAnnotations(sequenceDiagramAnnotations, diagram, {
    selected: ids,
    taken: sequenceDiagramAnnotations.targets(part),
    // Every note is placed automatically.
    places: new Map(),
  });
  return annotations.length > 0 ? { ...part, annotations } : part;
}
