import { describe, expect, it } from 'vitest';
import { kindRegistry } from './kinds';

describe('the kinds of the viewer', () => {
  it('has entity-relationship diagrams without the readers of other files', () => {
    const kind = kindRegistry.all().find(({ id }) => id === 'er-diagram');

    expect(kind).toBeDefined();
    // The element only shows documents: its bundle has a size budget.
    expect(kind?.importers).toBeUndefined();
  });
});
