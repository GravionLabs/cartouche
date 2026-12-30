import { describe, expect, it } from 'vitest';
import { dataFlowOutline } from './shape';

const BOX = { x: 10, y: 20, width: 140, height: 40 };

describe('dataFlowOutline', () => {
  it('rounds a process, less in a low box, and not an external entity', () => {
    expect(dataFlowOutline('external', BOX).lines).toBe(
      'M10 20H150A0 0 0 0 1 150 20V60A0 0 0 0 1 150 60H10A0 0 0 0 1 10 60V20A0 0 0 0 1 10 20Z',
    );
    expect(dataFlowOutline('process', BOX).lines).toBe(
      'M30 20H130A20 20 0 0 1 150 40V40A20 20 0 0 1 130 60H30A20 20 0 0 1 10 40V40A20 20 0 0 1 30 20Z',
    );
  });

  it('gives a store only the lines above and below, and fills all of it', () => {
    const { body, lines } = dataFlowOutline('store', BOX);

    expect(lines).toBe('M10 20H150M10 60H150');
    expect(body).toBe(dataFlowOutline('external', BOX).body);
  });
});
