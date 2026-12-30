import { describe, expect, it } from 'vitest';
import { largeCSharp } from './large-csharp';

const classCount = (text: string): number => text.match(/^ {4}public class /gm)?.length ?? 0;

describe('largeCSharp', () => {
  it('gives the same text on every run', () => {
    expect(largeCSharp(500)).toBe(largeCSharp(500));
  });

  it('starts with the first namespace, and its classes have seven members', () => {
    expect(largeCSharp(500).split('\n').slice(0, 15)).toEqual([
      'namespace Large.Part0',
      '{',
      '    public class Item0',
      '    {',
      '        public int Id { get; set; }',
      '        public string Code { get; set; }',
      '        public DateTime Created { get; set; }',
      '        public Large.Part0.Item1 Link { get; set; }',
      '        public void Rename(string code) { }',
      '        public int Count(int top) => top;',
      '        public bool IsOpen() => true;',
      '    }',
      '    public class Item1 : Large.Part0.Item0',
      '    {',
      '        public int Id { get; set; }',
    ]);
  });

  it('gives as many classes as asked for, in namespaces of ten', () => {
    expect(classCount(largeCSharp(500))).toBe(500);
    expect(classCount(largeCSharp(50))).toBe(50);
    expect(largeCSharp(500).match(/^namespace /gm)).toHaveLength(50);
  });

  it('gives no class for none', () => {
    expect(classCount(largeCSharp(0))).toBe(0);
  });
});
