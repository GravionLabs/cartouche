// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { CartoucheDiagramElement, defineCartoucheDiagram } from './index';

describe('without a DOM', () => {
  it('can be imported, and defining does nothing', () => {
    expect(typeof HTMLElement).toBe('undefined');
    expect(() => defineCartoucheDiagram()).not.toThrow();
    expect(CartoucheDiagramElement).toBeDefined();
  });
});
