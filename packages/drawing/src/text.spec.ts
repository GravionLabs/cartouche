import { describe, expect, it } from 'vitest';
import { cut } from './svg/frame';
import { textSize } from './text';

describe('textSize', () => {
  it('takes the longest line in width and every line in height', () => {
    expect(textSize('ab\nabcd')).toEqual({ width: 32, height: 36 });
  });

  it('counts a character outside the basic plane once', () => {
    expect(textSize('𝔸')).toEqual(textSize('A'));
  });

  it('gives Latin letters, digits and punctuation 8 px each', () => {
    const latin = 'Order_Service (v2): «ñandú» — “a…b”, 100% © ™ #1*';
    expect(textSize(latin).width).toBe(8 * Array.from(latin).length);
  });

  it.each([
    ['Chinese', '订'],
    ['Japanese kana', 'サ'],
    ['Korean', '한'],
    ['decomposed Korean', '한'.normalize('NFD')],
    ['a full-width form', 'Ａ'],
    ['full-width punctuation', '。'],
    ['an ideograph of a supplementary plane', '𠮷'],
    ['an emoji', '🚀'],
    ['a flag', '🇩🇪'],
    ['a family joined by zero width joiners', '👨‍👩‍👧‍👦'],
    ['an emoji with a skin tone', '👍🏽'],
    ['a symbol asked for as an emoji', '⚠️'],
    ['a keycap', '1️⃣'],
  ])('gives %s one wide character', (_, text) => {
    expect(textSize(text).width).toBe(16);
    expect(textSize(text + text).width).toBe(32);
  });

  it.each([
    ['a decomposed letter', 'é'.normalize('NFD')],
    ['a symbol that is text by default', '⚠'],
    ['a half-width kana', 'ｱ'],
  ])('gives %s one narrow character', (_, text) => {
    expect(textSize(text).width).toBe(8);
  });

  it('takes an empty text and more lines than a call takes arguments', () => {
    expect(textSize('')).toEqual({ width: 0, height: 18 });
    expect(textSize('\n'.repeat(200_000)).width).toBe(0);
  });
});

describe('cut', () => {
  it('leaves a text that fits', () => {
    expect(cut('订单', 32)).toBe('订单');
  });

  it('keeps as many Latin characters as before', () => {
    expect(cut('abcdefgh', 40)).toBe('abcd…');
    expect(cut('abcdefgh', 47)).toBe('abcd…');
    expect(cut('abcdefgh', 4)).toBe('…');
  });

  it('keeps as many wide characters as fit beside the ellipsis', () => {
    expect(cut('订单服务管理中心', 56)).toBe('订单服…');
    expect(cut('订单服务管理中心', 55)).toBe('订单…');
    expect(cut('ab订单', 40)).toBe('ab订…');
  });

  it('does not split a grapheme', () => {
    expect(cut('👨‍👩‍👧‍👦👨‍👩‍👧‍👦👨‍👩‍👧‍👦', 24)).toBe('👨‍👩‍👧‍👦…');
  });
});
