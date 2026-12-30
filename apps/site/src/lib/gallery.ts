// The gallery of the start page: one entry per kind of diagram, made from the kinds and the samples of
// the site, so that a new kind is added there and nowhere else.

import { dataFlowDiagramKind } from './kinds';
import { SAMPLE_GROUPS, type Sample } from './samples';

export interface GalleryEntry {
  /** The id of the kind. */
  readonly kind: string;
  /** The heading of the kind on the samples page. */
  readonly name: string;
  /** The page of the guide, below the `base` of the site. */
  readonly guide: string;
  /** The id of the sample that is pictured: the first one of the kind. */
  readonly sample: string;
}

/** The kinds that the gallery leaves out until they have a sample and a page of the guide (#940). */
export const NOT_YET_PICTURED: readonly string[] = [dataFlowDiagramKind.id];

/**
 * The entries in the order of `kinds`. Throws for a kind without a heading or a sample, so that the
 * build fails instead of leaving the kind out. Only {@link NOT_YET_PICTURED} are left out.
 */
export function galleryEntries(
  kinds: readonly { readonly id: string }[],
  samples: readonly Pick<Sample, 'id' | 'kind'>[],
): GalleryEntry[] {
  const pictured = kinds.filter(({ id }) => !NOT_YET_PICTURED.includes(id));
  return pictured.map(({ id }) => {
    const group = SAMPLE_GROUPS.find(({ kind }) => kind === id);
    const sample = samples.find(({ kind }) => kind === id);
    if (!group) throw new Error(`The kind ${id} has no heading in SAMPLE_GROUPS.`);
    if (!sample) throw new Error(`The kind ${id} has no sample in samples/.`);
    return { kind: id, name: group.heading, guide: group.guide, sample: sample.id };
  });
}
