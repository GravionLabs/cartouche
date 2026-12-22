import { type FileWriter, writeWhole } from './write-file';

function memory(failing?: 'writeFile' | 'rename') {
  const files = new Map<string, string>([['out.svg', 'before']]);
  const writer: FileWriter<string> = {
    async writeFile(uri, content) {
      // A full disk leaves what fitted.
      files.set(uri, new TextDecoder().decode(content).slice(0, 2));
      if (failing === 'writeFile') throw new Error('disk full');
      files.set(uri, new TextDecoder().decode(content));
    },
    async rename(from, to) {
      if (failing === 'rename') throw new Error('not allowed');
      files.set(to, files.get(from)!);
      files.delete(from);
    },
    async delete(uri) {
      if (!files.delete(uri)) throw new Error('not found');
    },
  };
  return { files, writer };
}

describe('writeWhole', () => {
  it('writes the file and leaves nothing else', async () => {
    const { files, writer } = memory();

    await writeWhole(writer, 'out.svg', '.out.tmp', 'after');

    expect([...files]).toEqual([['out.svg', 'after']]);
  });

  it.each(['writeFile', 'rename'] as const)(
    'leaves the file as before and no half one when %s fails',
    async (failing) => {
      const { files, writer } = memory(failing);

      await expect(writeWhole(writer, 'out.svg', '.out.tmp', 'after')).rejects.toThrow(
        /disk full|not allowed/,
      );

      expect([...files]).toEqual([['out.svg', 'before']]);
    },
  );
});
