import { describe, expect, it } from 'vitest';
import { kindRegistry } from './kinds';

describe('the kinds of the viewer', () => {
  it.each([
    'class-diagram',
    'er-diagram',
    'state-diagram',
    'sequence-diagram',
    'deployment-diagram',
  ])('has %s without the readers of other files and without drawing a part', (name) => {
    const kind = kindRegistry.all().find(({ id }) => id === name);

    expect(kind).toBeDefined();
    // The element only shows documents: its bundle has a size budget.
    expect(kind?.importers).toBeUndefined();
    expect(kind).not.toHaveProperty('part');
  });
});
