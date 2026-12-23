// The pictures of the samples in the dialog of New. Each kind has its own in `pictures.json`, drawn
// from `samples/` by `pnpm --filter @gravionlabs/cartouche-editor pictures`; `pictures.spec.ts` fails
// when one is missing or out of date. Each file is a chunk, loaded when the dialog shows its kind.

import type { SamplePicture } from '../documents/editor-kind';

type Pictures = Readonly<Record<string, SamplePicture>>;

/** The picture of the sample `id` in the pictures that `load` imports. */
export function pictureIn(
  load: () => Promise<{ default: Pictures }>,
  id: string,
): () => Promise<SamplePicture> {
  return async () => {
    const picture = (await load()).default[id];
    if (!picture) throw new Error(`No picture of the sample "${id}"`);
    return picture;
  };
}
