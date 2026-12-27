import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { comment, frame, text } from './plantuml';

describe('text', () => {
  it('leaves words and single signs as they are', () => {
    expect(text('a sign-in: customer_id, (x), 0..*')).toBe('a sign-in: customer_id, (x), 0..*');
    expect(text('Ärger 漢 😀')).toBe('Ärger 漢 😀');
  });

  it.each(Array.from('<>"\'\\~[]{}%$@#&|«»'))('writes %s as a code', (sign) => {
    const code = sign.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0');
    expect(text(`a${sign}b`)).toBe(`a<U+${code}>b`);
  });

  it('writes a sign that is doubled as codes', () => {
    expect(text('a__b**c//d')).toBe('a<U+005F><U+005F>b<U+002A><U+002A>c<U+002F><U+002F>d');
  });

  it('writes a sign at the start that begins a statement as a code', () => {
    expect(text('-a')).toBe('<U+002D>a');
    expect(text('!include x')).toBe('<U+0021>include x');
    expect(text('(C,red)')).toBe('<U+0028>C,red)');
    expect(text('..')).toBe('<U+002E>.');
    expect(text('.net')).toBe('.net');
  });

  it('puts a text on one line and keeps nothing as a space', () => {
    expect(text(' a\r\n\tb\u2028c\u0000d\ue100e ')).toBe('a b c d e');
    expect(text('')).toBe('<U+00A0>');
    expect(text(' \n ')).toBe('<U+00A0>');
  });

  it('keeps every text in its place', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary' }), (value) => {
        const written = text(value);
        expect(written.replace(/<U\+[0-9A-F]{4}>/g, '')).not.toMatch(
          /[<>"'\\~[\]{}%$@#&|«»\p{Cc}\n\r\u2028\u2029]/u,
        );
      }),
    );
  });
});

describe('comment', () => {
  it('is one line, and a backslash at its end does not reach the next', () => {
    expect(comment('a\nb')).toBe("' a b");
    expect(comment('a\\')).toBe("' a\\ .");
  });

  it('does not let a text start a diagram', () => {
    expect(comment('@startuml, a @StartMindMap b@c.d')).toBe(
      "' @ startuml, a @ StartMindMap b@c.d",
    );
  });
});

describe('frame', () => {
  it('writes the name as title between the marks', () => {
    expect(frame('A "b"', ['x'])).toBe('@startuml\ntitle A <U+0022>b<U+0022>\nx\n@enduml\n');
    expect(frame('', [])).toBe('@startuml\ntitle <U+00A0>\n@enduml\n');
  });

  // PlantUML refuses such a title as a syntax error.
  it.each(['€', '?', '? !', '🎰', '日本'])(
    'adds a letter to the title %s, which has none',
    (name) => {
      expect(frame(name, [])).toContain(`title ${text(name)}<U+00A0>\n`);
    },
  );

  it.each(['a', '1', '_', '€.', '€<'])('leaves the title %s as it is', (name) => {
    expect(frame(name, [])).toContain(`title ${text(name)}\n`);
  });
});
