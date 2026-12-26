import { DiagramFormatError } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';
import {
  Cursor,
  decode,
  ids,
  MermaidSource,
  mermaidKeyword,
} from '@gravionlabs/cartouche-drawing/mermaid-source';

class Lines extends MermaidSource {
  settingsMet = false;

  protected settings(): void {
    this.settingsMet = true;
  }

  all(): [number, string][] {
    const lines: [number, string][] = [];
    for (let cursor = this.line(); cursor; cursor = this.line()) {
      lines.push([cursor.line, cursor.rest()]);
    }
    return lines;
  }
}

describe('the shared reader of Mermaid text', () => {
  it('skips comments, empty lines and directives, and keeps the line numbers', () => {
    const source = new Lines('%% a comment\r\n\r\n%%{init: {}}%%\r\n  erDiagram\r\n');
    expect(source.all()).toEqual([[4, 'erDiagram']]);
    expect(source.settingsMet).toBe(true);
  });

  it('names the kind of diagram, or nothing when the text cannot be read', () => {
    expect(mermaidKeyword('---\ntitle: Shop\n---\nerDiagram\n')).toBe('erDiagram');
    expect(mermaidKeyword('%%{init:\nerDiagram')).toBe('');
    expect(mermaidKeyword('')).toBe('');
  });

  it('turns entity codes back and hands out each id once', () => {
    expect(decode('#lt;a#62; #nope;')).toBe('<a> #nope;');
    const id = ids();
    expect([id('a'), id('a'), id('a-2')]).toEqual(['a', 'a-2', 'a-2-2']);
  });

  it('says where the text is wrong', () => {
    expect(() => new Cursor('  x', 3).fail('Unexpected text')).toThrow(DiagramFormatError);
  });
});
