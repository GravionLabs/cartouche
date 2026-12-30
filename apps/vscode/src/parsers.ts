import type { CodeParser, Language, LoadParser } from '@gravionlabs/cartouche-code';

/** The parser of each language, loaded by `load` on first use and shared. */
export function createParsers(load: LoadParser): LoadParser {
  const parsers = new Map<string, Promise<CodeParser>>();
  return (language: Language) => {
    let parser = parsers.get(language.id);
    if (!parser) {
      parser = load(language).catch((error: unknown) => {
        // A failed start is tried again next time.
        parsers.delete(language.id);
        throw error;
      });
      parsers.set(language.id, parser);
    }
    return parser;
  };
}
