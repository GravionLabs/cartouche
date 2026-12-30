import type { CodeParser, Language } from '@gravionlabs/cartouche-code';
import { createParsers } from './parsers';

const language = { id: 'csharp', grammar: 'grammar.wasm' } as Language;
const parser = {} as CodeParser;

describe('createParsers', () => {
  it('loads the parser of a language once for all who ask', async () => {
    const load = vi.fn<() => Promise<CodeParser>>().mockResolvedValue(parser);
    const parsers = createParsers(load);

    const [first, second] = await Promise.all([parsers(language), parsers(language)]);

    expect(first).toBe(parser);
    expect(second).toBe(parser);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('loads again after a load that failed', async () => {
    const load = vi
      .fn<() => Promise<CodeParser>>()
      .mockRejectedValueOnce(new Error('not there'))
      .mockResolvedValue(parser);
    const parsers = createParsers(load);

    await expect(parsers(language)).rejects.toThrow('not there');

    await expect(parsers(language)).resolves.toBe(parser);
  });
});
