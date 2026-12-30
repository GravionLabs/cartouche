// The reader of Compose files: its time grows linearly with the text.
// Budgets in milliseconds: docs/specs/performance-budgets.md, which says how to set one.

import { expectWithinBudget, measure } from '@gravionlabs/cartouche-format/testing/perf';
import { describe, expect, it } from 'vitest';
import { readDeploymentDiagramCompose } from './compose-read';

/** How many times the small file the large one is. */
const FACTOR = 8;

/** Linear time gives `FACTOR`, quadratic time its square; the rest is room for a busy machine. */
const MOST = 3 * FACTOR;

/** Each service needs the three before it, and has settings that are left out. */
function composeFile(services: number): string {
  const lines = ['services:'];
  for (let i = 0; i < services; i++) {
    lines.push(`  service-${i}:`, `    image: registry.example.com/service-${i}:1.${i}`);
    lines.push('    environment:', `      PORT: "${8000 + i}"`, `    ports: ["${8000 + i}:80"]`);
    if (i >= 3)
      lines.push(`    depends_on: [service-${i - 1}, service-${i - 2}, service-${i - 3}]`);
  }
  return `${lines.join('\n')}\n`;
}

describe('reading Compose files', () => {
  const time = (services: number): number => {
    const text = composeFile(services);
    return measure(() => readDeploymentDiagramCompose(text, { name: 'large' }));
  };

  it('grows linearly with the text and is within its budget', () => {
    const small = time(200);
    const large = time(200 * FACTOR);
    expectWithinBudget(`deployment-diagram, ${200 * FACTOR} services: read Compose`, large, 450);
    expect(large / small).toBeLessThan(MOST);
  });
});
