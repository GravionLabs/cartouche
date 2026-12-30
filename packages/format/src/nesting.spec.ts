import { describe, expect, it } from 'vitest';
import { onlyInHolders } from './nesting';

describe('onlyInHolders', () => {
  it('leaves out a parent that holds nothing or does not exist, and changes nothing else', () => {
    const elements = [
      { id: 'zone', holds: true },
      { id: 'card', holds: false, parent: 'zone' },
      { id: 'in-card', holds: false, parent: 'card' },
      { id: 'lost', holds: false, parent: 'nowhere' },
    ];
    expect(onlyInHolders(elements, ({ holds }) => holds)).toEqual([
      { id: 'zone', holds: true },
      { id: 'card', holds: false, parent: 'zone' },
      { id: 'in-card', holds: false },
      { id: 'lost', holds: false },
    ]);
  });
});
