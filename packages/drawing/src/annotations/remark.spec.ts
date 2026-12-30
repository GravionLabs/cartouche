import type { Annotation } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';
import { mermaidAnnotations } from '../mermaid';
import { plantUmlAnnotations } from '../plantuml';
import { namesOf } from './remark';

const nameOf = namesOf(
  [
    { id: 'a', name: 'Order' },
    { id: 'b', name: '  ' },
  ],
  [{ id: 'l', from: 'a', to: 'gone' }],
);

const ANNOTATIONS: readonly Annotation[] = [
  { id: '1', type: 'note', text: 'alone' },
  { id: '2', type: 'note', text: 'on a line', to: 'l' },
  { id: '3', type: 'note', text: 'two\nlines', to: 'nothing' },
  { id: '4', type: 'frame', name: 'Phase 1', around: ['a', 'b'] },
  { id: '5', type: 'frame', around: ['a'] },
];

describe('the comments on notes and frames', () => {
  it('are lines of Mermaid with the texts and names', () => {
    expect(mermaidAnnotations(ANNOTATIONS, nameOf)).toEqual([
      '  %% note: alone',
      '  %% note on line from Order to gone #40;unknown#41;: on a line',
      '  %% note on nothing #40;unknown#41;: two lines',
      '  %% frame Phase 1 around Order, b',
      '  %% frame around Order',
    ]);
  });

  it('are lines of PlantUML with the texts and names', () => {
    expect(plantUmlAnnotations(ANNOTATIONS, nameOf)).toEqual([
      "' note: alone",
      "' note on line from Order to gone (unknown): on a line",
      "' note on nothing (unknown): two lines",
      "' frame Phase 1 around Order, b",
      "' frame around Order",
    ]);
  });

  it('are none without annotations', () => {
    expect(mermaidAnnotations(undefined, nameOf)).toEqual([]);
    expect(plantUmlAnnotations([], nameOf)).toEqual([]);
  });
});
