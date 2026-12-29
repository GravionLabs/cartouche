// The reference to another interaction (`ref`) through everything a sequence diagram can do.

import { describe, expect, it } from 'vitest';
import { carrySequenceElements } from './carry';
import { copySequenceElements, cutSequenceElements, pasteSequenceElements } from './clipboard';
import { renderSequenceDiagramDiffSvg } from './compare';
import { describeSequenceDiagram } from './describe';
import { diffSequenceDiagrams } from './diff';
import {
  addInteractionRef,
  addNote,
  changeInteractionRef,
  changeMessage,
  moveMessage,
  removeFragment,
  removeMessage,
  removeParticipant,
} from './edits';
import { layoutSequenceDiagram } from './layout';
import { renderSequenceDiagramMarkdown } from './markdown';
import { renderSequenceDiagramMermaid } from './mermaid';
import type { InteractionRef, SequenceDiagram, SequenceItem } from './model';
import { parseSequenceDiagram } from './parse';
import { serializeSequenceDiagram } from './serialize';
import { renderSequenceDiagramSvg } from './svg';
import { validateSequenceDiagram } from './validate';
import { walkSequenceDiagram } from './walkthrough';

const TEXT = `kind: sequence-diagram
version: 1
name: Order
participants:
  - id: a
    name: Customer
    kind: actor
  - id: b
    name: Shop
    kind: participant
  - id: c
    name: Stock
    kind: participant
messages:
  - id: order
    from: a
    to: b
    text: order
    kind: sync
  - id: pay
    ref: Payment
    over:
      - c
      - a
    file: payment.uml.yaml
  - fragment: opt
    messages:
      - id: ship
        ref: Shipping
        over:
          - b
notes:
  - on: a
    after: pay
    text: paid
`;

const diagram = parseSequenceDiagram(TEXT);
const pay = diagram.messages[1] as InteractionRef;
const idsOf = (items: readonly SequenceItem[]): string[] =>
  items.flatMap((item) => ('fragment' in item ? idsOf(item.messages) : [item.id]));
const withRef = (fields: Partial<InteractionRef>): SequenceDiagram => ({
  ...diagram,
  messages: [{ ...pay, ...fields }],
  notes: undefined,
});

describe('the file of a reference', () => {
  it('is read and written byte for byte', () => {
    expect(pay).toEqual({ id: 'pay', ref: 'Payment', over: ['c', 'a'], file: 'payment.uml.yaml' });
    expect(serializeSequenceDiagram(diagram)).toBe(TEXT);
  });

  it.each([
    ['{ id: r, ref: x }', 'messages[0].over must name at least one participant'],
    ['{ id: r, ref: x, over: [] }', 'messages[0].over must name at least one participant'],
    ['{ id: r, ref: "", over: [a] }', 'messages[0].ref must be a text that is not empty'],
    ['{ ref: x, over: [a] }', 'messages[0].id must be a text that is not empty'],
    ['{ id: r, ref: x, over: a }', 'messages[0].over must be a list'],
    ['{ id: r, ref: x, over: [a], kind: sync }', 'messages[0].kind is not a known field'],
  ])('refuses %s', (entry, problem) => {
    const text = `kind: sequence-diagram\nversion: 1\nname: A\nmessages:\n  - ${entry}\n`;
    expect(() => parseSequenceDiagram(text)).toThrow(problem);
  });
});

describe('the picture of a reference', () => {
  const layout = layoutSequenceDiagram(diagram);
  const x = (id: string) => layout.lifelines.get(id)!.x;

  it('is a frame across all lifelines from the first to the last it is over', () => {
    const box = layout.elements.get('pay')!;
    expect(box.x).toBeLessThan(x('a'));
    expect(box.x + box.width).toBeGreaterThan(x('c'));
    expect(box.y).toBeGreaterThan(layout.elements.get('order')!.y);
    expect(box.y + box.height).toBeLessThan(layout.elements.get('@messages[2]')!.y);
  });

  it('over one participant is centered on it and keeps clear of its neighbors', () => {
    const long = layoutSequenceDiagram(withRef({ over: ['b'], ref: 'x'.repeat(80) }));
    const box = long.elements.get('pay')!;
    expect(box.x + box.width / 2).toBe(long.lifelines.get('b')!.x);
    expect(box.x).toBeGreaterThan(long.lifelines.get('a')!.x);
    expect(box.x + box.width).toBeLessThan(long.lifelines.get('c')!.x);
    expect(box.x).toBeGreaterThanOrEqual(0);
  });

  it('has room for a text wider than the lifelines are apart', () => {
    const wide = layoutSequenceDiagram(withRef({ over: ['a', 'b'], ref: 'x'.repeat(80) }));
    expect(wide.elements.get('pay')!.width).toBeGreaterThan(80 * 6);
  });

  it('is left out without a known participant', () => {
    const none = withRef({ over: ['nobody'] });
    expect(layoutSequenceDiagram(none).elements.has('pay')).toBe(false);
    expect(renderSequenceDiagramSvg(none)).not.toContain('>ref<');
  });

  it('has `ref` in the corner and the text', () => {
    const svg = renderSequenceDiagramSvg(diagram);
    expect(svg).toMatch(/>ref<\/text>/);
    expect(svg).toContain('Payment');
    expect(svg).toContain('Shipping');
  });

  it('is named by the text alternative', () => {
    expect(describeSequenceDiagram(diagram)).toBe(
      '3 participants, 1 message and 2 references in 1 fragment.',
    );
    expect(renderSequenceDiagramSvg(diagram)).toContain('2 references');
  });

  it('keeps a participant it is over from being created later', () => {
    const created = withRef({ over: ['b'] });
    const later: SequenceDiagram = {
      ...created,
      messages: [...created.messages, { id: 'new', from: 'a', to: 'b', kind: 'create' }],
    };
    const { elements } = layoutSequenceDiagram(later);
    expect(elements.get('b')!.y).toBeLessThan(elements.get('pay')!.y);
    expect(validateSequenceDiagram(later).map(({ code }) => code)).toEqual([
      'created-participant-exists',
    ]);
  });
});

describe('the edits of a reference', () => {
  it('adds one, under a new id', () => {
    const next = addInteractionRef(diagram, { ref: 'Refund', over: ['b', 'b'] }, { index: 0 });
    expect(next.messages[0]).toEqual({ id: 'ref-1', ref: 'Refund', over: ['b'] });
    for (const fields of [
      { ref: '', over: ['a'] },
      { ref: 'x', over: [] },
      { ref: 'x', over: ['nobody'] },
    ]) {
      expect(addInteractionRef(diagram, fields)).toBe(diagram);
    }
  });

  it('changes text, participants and file, and keeps what it needs', () => {
    const next = changeInteractionRef(diagram, 'pay', { ref: 'Pay', over: ['b'], file: '' });
    expect(next.messages[1]).toEqual({ id: 'pay', ref: 'Pay', over: ['b'] });
    for (const changes of [{ ref: '' }, { over: [] }, { over: ['nobody'] }, { over: ['c', 'a'] }]) {
      expect(changeInteractionRef(diagram, 'pay', changes)).toBe(diagram);
    }
    expect(changeMessage(diagram, 'pay', { text: 'no' })).toBe(diagram);
  });

  it('moves and removes it like a message, also into a fragment', () => {
    const moved = moveMessage(diagram, 'pay', { fragment: '@messages[2]', index: 0 });
    expect(idsOf(moved.messages)).toEqual(['order', 'pay', 'ship']);
    expect(moved.messages).toHaveLength(2);
    const removed = removeMessage(diagram, 'pay');
    expect(idsOf(removed.messages)).toEqual(['order', 'ship']);
    expect(removed.notes).toEqual([{ on: ['a'], after: 'order', text: 'paid' }]);
    expect(removeFragment(diagram, '@messages[2]').messages).toHaveLength(2);
    expect(addNote(diagram, { on: ['b'], after: 'ship', text: 'n' }).notes).toHaveLength(2);
  });

  it('loses a removed participant, and goes with its last one', () => {
    const without = removeParticipant(diagram, 'a');
    expect(without.messages[0]).toEqual({ ...pay, over: ['c'] });
    expect(removeParticipant(without, 'c').messages).toHaveLength(1);
  });

  it('is copied with its participants and pasted under a new id', () => {
    const copy = copySequenceElements(diagram, ['pay'])!;
    expect(copy.participants.map(({ id }) => id)).toEqual(['a', 'c']);
    expect(copy.notes).toHaveLength(1);
    const empty: SequenceDiagram = { ...diagram, participants: [], messages: [], notes: undefined };
    const pasted = pasteSequenceElements(empty, copy);
    expect(pasted.diagram.messages).toEqual([
      { ...pay, id: 'ref-1', over: ['participant-2', 'participant-1'] },
    ]);
    expect(pasted.ids).toContain('ref-1');
    expect(cutSequenceElements(diagram, ['pay']).messages).toHaveLength(2);
    expect(cutSequenceElements(diagram, ['pay']).notes).toBeUndefined();
  });

  it('is found again in a newer model', () => {
    expect(carrySequenceElements(diagram, removeMessage(diagram, 'order'), ['pay'])).toEqual([
      'pay',
    ]);
  });
});

describe('what else knows a reference', () => {
  it('reports an unknown participant as an error', () => {
    expect(validateSequenceDiagram(withRef({ over: ['a', 'nobody'] }))).toEqual([
      expect.objectContaining({
        severity: 'error',
        code: 'unknown-participant',
        elementId: 'pay',
        path: ['messages', 0, 'over', 1],
      }),
    ]);
  });

  it.each(['/etc/x.uml.yaml', 'C:\\x.uml.yaml', '\\\\host\\x', 'https://x.test/a', 'file:x'])(
    'warns about the file %s',
    (file) => {
      expect(validateSequenceDiagram(withRef({ file }))).toEqual([
        expect.objectContaining({
          severity: 'warning',
          code: 'file-not-relative',
          path: ['messages', 0, 'file'],
        }),
      ]);
    },
  );

  it.each(['a.uml.yaml', '../a.uml.yaml', './sub dir/a:b.uml.yaml'])(
    'accepts the file %s',
    (file) => {
      expect(validateSequenceDiagram(withRef({ file }))).toEqual([]);
    },
  );

  it('is one step of the walkthrough', () => {
    const { steps } = walkSequenceDiagram(diagram);
    expect(steps.map(({ entry }) => entry.id)).toEqual(['order', 'pay', 'ship']);
    expect(steps[2]!.fragments).toEqual([{ fragment: 'opt', label: undefined }]);
  });

  it('is a note over the first and last participant in Mermaid', () => {
    const text = renderSequenceDiagramMermaid(diagram);
    expect(text).toContain('  note over p0,p2: Payment\n  note over p0: paid\n');
    expect(text).toContain('    note over p1: Shipping\n');
  });

  it('is a row of the Markdown page', () => {
    const page = renderSequenceDiagramMarkdown(diagram, { baseName: 'order' });
    expect(page).toMatch(/\| 2 +\| Stock, Customer +\| +\| Payment \(payment\.uml\.yaml\) +\| ref/);
  });

  it('is compared by id', () => {
    const next = changeInteractionRef(diagram, 'pay', { over: ['a'], ref: 'Pay' });
    expect(diffSequenceDiagrams(diagram, next).changes).toEqual([
      expect.objectContaining({ change: 'changed', element: 'reference', id: 'pay' }),
    ]);
    const gone = removeMessage(diagram, 'pay');
    expect(diffSequenceDiagrams(diagram, gone).changes).toContainEqual(
      expect.objectContaining({ change: 'removed', element: 'reference', name: 'Payment' }),
    );
    expect(renderSequenceDiagramDiffSvg(diagram, gone)).toContain('Payment');
  });
});
