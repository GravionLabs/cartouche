import { describe, expect, it } from 'vitest';
import { isRelativePath } from './relative-path';

describe('isRelativePath', () => {
  it.each(['b.uml.yaml', './b.uml.yaml', '../x/b.uml.yaml', 'a b/c.uml.yaml'])(
    'takes %s',
    (path) => {
      expect(isRelativePath(path)).toBe(true);
    },
  );

  it.each(['/etc/x', '\\\\host\\x', 'C:\\x', 'c:x', 'https://x.test/a', 'file:x'])(
    'refuses %s',
    (path) => {
      expect(isRelativePath(path)).toBe(false);
    },
  );
});
