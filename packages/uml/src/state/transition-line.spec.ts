import { describe, expect, it } from 'vitest';
import { transitionText } from './labels';
import { parseTransitionLine } from './transition-line';

const parts = (trigger?: string, guard?: string, action?: string) => ({
  parts: { trigger, guard, action },
});

describe('the line of a transition', () => {
  it('reads every part, each of which may be left out', () => {
    expect(parseTransitionLine('pay [amount > 0] / book')).toEqual(
      parts('pay', 'amount > 0', 'book'),
    );
    expect(parseTransitionLine('  pay[ok]/book  ')).toEqual(parts('pay', 'ok', 'book'));
    expect(parseTransitionLine('after 7 days')).toEqual(parts('after 7 days'));
    expect(parseTransitionLine('[ok]')).toEqual(parts(undefined, 'ok'));
    expect(parseTransitionLine('/ send reminder')).toEqual(
      parts(undefined, undefined, 'send reminder'),
    );
    expect(parseTransitionLine('pay / book')).toEqual(parts('pay', undefined, 'book'));
    expect(parseTransitionLine('[ok] / book')).toEqual(parts(undefined, 'ok', 'book'));
    expect(parseTransitionLine('   ')).toEqual(parts());
  });

  it('keeps brackets and slashes that belong to a part', () => {
    expect(parseTransitionLine('move(a/b) [items[0] > 1] / x = y / z[1]')).toEqual(
      parts('move(a/b)', 'items[0] > 1', 'x = y / z[1]'),
    );
    expect(parseTransitionLine('/ reset [all]')).toEqual(
      parts(undefined, undefined, 'reset [all]'),
    );
  });

  it('explains what cannot be read', () => {
    const error = (line: string) => {
      const read = parseTransitionLine(line);
      return 'error' in read ? read.error : undefined;
    };
    expect(error('pay [ok')).toBe('The "]" after the guard is missing.');
    expect(error('pay ok] / book')).toBe('A "[" before the guard is missing.');
    expect(error('pay []')).toBe('The guard between "[" and "]" is missing.');
    expect(error('pay [ok] book')).toBe('Only "/" and the action can follow the guard.');
    expect(error('pay /')).toBe('The action after "/" is missing.');
  });

  it('reads what the label of a transition says', () => {
    const transition = { id: 't', from: 'a', to: 'b', trigger: 'pay', guard: 'ok', action: 'book' };

    expect(parseTransitionLine(transitionText(transition))).toEqual(parts('pay', 'ok', 'book'));
  });
});
