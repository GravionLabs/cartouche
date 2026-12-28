import type { HostError } from './host';

/** The window of a page whose clipboard takes pictures. */
export type PictureWindow = Pick<Window & typeof globalThis, 'ClipboardItem'> & {
  readonly navigator: { readonly clipboard: Pick<Clipboard, 'write'> };
};

const PNG_TYPE = 'image/png';

/** Not every browser can, and none outside a secure context. */
export function takesPictures(view: unknown): view is PictureWindow {
  const page = view as Partial<PictureWindow> | null | undefined;
  return (
    typeof page?.ClipboardItem === 'function' &&
    typeof page.navigator?.clipboard?.write === 'function'
  );
}

/**
 * Writes a PNG to the clipboard of a page, for a `Host.copy` with an image. It writes before its
 * first `await`: WebKit allows it only within the click, so the picture goes in as a promise. When
 * there is no picture it fails with the error of `image`, when the clipboard does not take it with
 * what `refused` makes of its error.
 */
export async function writePicture(
  view: PictureWindow,
  image: Uint8Array | Promise<Uint8Array>,
  refused: (error: unknown) => HostError,
): Promise<void> {
  /** Why there is no picture; the browser would only say that the write failed. */
  let failure: { readonly error: unknown } | undefined;
  const png = Promise.resolve(image).then(
    (content) => new Blob([content as BlobPart], { type: PNG_TYPE }),
    (error: unknown) => {
      failure = { error };
      throw error;
    },
  );
  // A clipboard that refuses the write does not wait for the picture.
  png.catch(() => {});
  try {
    await view.navigator.clipboard.write([new view.ClipboardItem({ [PNG_TYPE]: png })]);
  } catch (error) {
    if (failure) throw failure.error;
    throw refused(error);
  }
}
