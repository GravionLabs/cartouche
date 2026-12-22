/** The part of `vscode.workspace.fs` that writing needs, over any kind of URI. */
export interface FileWriter<U> {
  writeFile(uri: U, content: Uint8Array): PromiseLike<void>;
  rename(from: U, to: U, options: { overwrite: boolean }): PromiseLike<void>;
  delete(uri: U): PromiseLike<void>;
}

/**
 * Writes a whole file or none: into `temporary`, which lies beside the target, and from there into
 * its place. After a failure the target is as before and `temporary` is gone.
 */
export async function writeWhole<U>(
  files: FileWriter<U>,
  target: U,
  temporary: U,
  content: string | Uint8Array,
): Promise<void> {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
  try {
    await files.writeFile(temporary, bytes);
    await files.rename(temporary, target, { overwrite: true });
  } catch (error) {
    try {
      await files.delete(temporary);
    } catch {
      // It was never written.
    }
    throw error;
  }
}
