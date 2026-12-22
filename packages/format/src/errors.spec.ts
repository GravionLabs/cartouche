import { describe, expect, it } from 'vitest';
import { DiagramFormatError, DiagramVersionError, formatPath } from '@gravionlabs/cartouche-format';

describe('DiagramFormatError', () => {
  it('carries the path into the document', () => {
    const error = new DiagramFormatError('bad', ['nodes', 2, 'name']);
    expect(error).toMatchObject({ name: 'DiagramFormatError', path: ['nodes', 2, 'name'] });
    expect(new DiagramFormatError('bad').path).toEqual([]);
  });

  it('is what a version error is, too, at the version', () => {
    const error = new DiagramVersionError('newer', 7);
    expect(error).toBeInstanceOf(DiagramFormatError);
    expect(error).toMatchObject({ name: 'DiagramVersionError', version: 7, path: ['version'] });
  });
});

describe('formatPath', () => {
  it('writes a path as it reads in a message', () => {
    expect(formatPath(['nodes', 2, 'items', 0, 'name'])).toBe('nodes[2].items[0].name');
    expect(formatPath([])).toBe('');
  });
});
