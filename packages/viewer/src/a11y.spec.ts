import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';
import { defineCartoucheDiagram } from './element';
import {
  activities,
  classes,
  components,
  dataFlow,
  deployment,
  flowchart,
  mindMap,
  sequence,
  states,
  useCases,
} from './testing';

defineCartoucheDiagram();

/** Serious or critical findings. jsdom has no layout, so the color contrast rule is off. */
async function findings(root: Element): Promise<string[]> {
  const { violations } = await axe.run(root, { rules: { 'color-contrast': { enabled: false } } });
  return violations
    .filter(({ impact }) => impact === 'serious' || impact === 'critical')
    .map(({ id, nodes }) => `${id}: ${nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

afterEach(() => document.body.replaceChildren());

describe('axe', () => {
  it.each(['light', 'dark'])('finds nothing serious, %s theme', async (theme) => {
    const sources = [
      classes,
      sequence,
      states,
      activities,
      components,
      useCases,
      deployment,
      mindMap,
      flowchart,
      dataFlow,
      'not a diagram',
    ];
    const elements = sources.map((source) => {
      const element = document.createElement('cartouche-diagram');
      element.setAttribute('theme', theme);
      element.setAttribute('source', source);
      const settled = new Promise((resolve) => {
        element.addEventListener('load', resolve);
        element.addEventListener('error', resolve);
      });
      document.body.append(element);
      return settled;
    });
    await Promise.all(elements);
    expect(await findings(document.body)).toEqual([]);
  });
});
