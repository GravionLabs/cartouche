import { describe, expect, it } from 'vitest';
import { chooseImporter, importersOf } from './importers';
import type { DiagramKind, Importer } from './kind';
import { createKindRegistry } from './registry';

const kind = (id: string, filePatterns: string[], word?: string) => {
  const importer = {
    id: 'other',
    filePatterns,
    ...(word && { accepts: ([file]: readonly { content: string }[]) => file!.content === word }),
  } as unknown as Importer<unknown>;
  return { id, importers: [importer] } as unknown as DiagramKind<unknown>;
};

const registry = createKindRegistry([
  kind('first', ['*.txt'], 'a'),
  kind('second', ['*.txt'], 'b'),
  kind('compose', ['*compose.yaml', '*compose.*.yaml'], 'c'),
  kind('any', ['*.yaml']),
]);
const ids = (name: string, content: string, format?: string) =>
  importersOf({ name, content }, registry, format).map(({ kind: { id } }) => id);
const chosen = (name: string, content: string) =>
  chooseImporter(importersOf({ name, content }, registry), [{ name, content }])?.kind.id;

describe('the importer of a file', () => {
  it('is one of those with its ending, whatever the case', () => {
    expect(ids('A.TXT', 'b')).toEqual(['first', 'second']);
    expect(ids('a.md', 'b')).toEqual([]);
  });

  it('is chosen by the content, else the first', () => {
    expect(chosen('a.txt', 'b')).toBe('second');
    expect(chosen('a.txt', 'z')).toBe('first');
    expect(chosen('a.md', 'b')).toBeUndefined();
  });

  it('needs a yes of the content for a name that a diagram can have', () => {
    expect(ids('a-compose.yaml', 'c')).toEqual(['compose']);
    expect(ids('a-compose.yaml', 'z')).toEqual([]);
  });

  it('is found by a pattern with text in the middle', () => {
    expect(ids('docker-compose.dev.yaml', 'c')).toEqual(['compose']);
    expect(ids('docker-composeXdev.yaml', 'c')).toEqual([]);
  });

  it('of a chosen format needs only the last ending of the name', () => {
    expect(ids('stack.yaml', 'c')).toEqual([]);
    expect(ids('stack.yaml', 'c', 'other')).toEqual(['compose']);
    expect(ids('stack.yaml', 'z', 'other')).toEqual([]);
    expect(ids('stack.md', 'c', 'other')).toEqual([]);
    expect(ids('stack.yaml', 'c', 'unknown')).toEqual([]);
  });
});
