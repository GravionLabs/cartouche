// The proof that the contract carries a third kind: Ariadne's saga core, registered by an adapter of testdata/.
// Everything after registering goes through the registry and `openDocument`.
import { describe, expect, it } from 'vitest';
import {
  DiagramFormatError,
  DiagramVersionError,
  createKindRegistry,
  openDocument,
} from '@gravionlabs/cartouche-format';
import { sagaKind } from '../../../testdata/saga-kind/adapter';
import adapterSource from '../../../testdata/saga-kind/adapter.ts?raw';
import unmarked from '../../../testdata/saga-kind/order.saga.yaml?raw';
import { noteKind } from './testing-kind';

const registry = createKindRegistry([noteKind('note'), sagaKind]);
const marked = `kind: saga\n${unmarked}`;

/** A compensation has no label box in the saga layout, and a loop runs back. */
const backwards = `version: 3
direction: top-bottom
nodes:
  - id: a
    type: start
    name: Initial
  - id: b
    type: state
    name: Waiting
edges:
  - id: go
    source: a
    target: b
    kind: forward
    event: Started
  - id: again
    source: b
    target: b
    kind: forward
    event: Retried
  - id: undo
    source: b
    target: a
    kind: compensation
`;

function refusal(text: string): DiagramFormatError {
  let error: unknown;
  try {
    openDocument(text, registry);
  } catch (e) {
    error = e;
  }
  expect(error).toBeInstanceOf(DiagramFormatError);
  return error as DiagramFormatError;
}

it('has an adapter of fewer than 150 lines', () => {
  expect(adapterSource.trimEnd().split('\n').length).toBeLessThan(150);
});

describe.each([
  ['with a field kind', marked],
  ['without a field kind', unmarked],
])('a saga %s', (_, text) => {
  const { kind, model, notes } = openDocument(text, registry);

  it('opens as a saga', () => {
    expect(kind).toBe(registry.get('saga'));
    expect(notes).toEqual([]);
  });

  it('is checked', () => {
    expect(kind.validate(model)).toContainEqual(
      expect.objectContaining({ severity: 'info', elementId: 'edge-1' }),
    );
  });

  it('is written back unchanged', () => {
    expect(kind.serialize(model)).toBe(text);
  });

  it('is drawn as SVG', () => {
    const svg = kind.svg(model, {});
    expect(svg).toMatch(/^<svg [^]*<\/svg>$/);
    expect(svg).toContain('>ChargingPayment</text>');
    expect(kind.svg(model, { idPrefix: 'one-' })).toContain('id="one-title"');
  });

  it('has a rectangle and a path for each element', () => {
    const { bounds, elements } = kind.layout(model);
    expect(elements.size).toBe(11);
    for (const [id, rect] of elements) {
      expect(kind.elementAt(model, kind.pathOf(model, id)!)).toBe(id);
      expect(rect.x).toBeGreaterThanOrEqual(bounds.x);
      expect(rect.y).toBeGreaterThanOrEqual(bounds.y);
      expect(rect.x + rect.width).toBeLessThanOrEqual(bounds.x + bounds.width);
      expect(rect.y + rect.height).toBeLessThanOrEqual(bounds.y + bounds.height);
    }
    expect(kind.pathOf(model, 'absent')).toBeUndefined();
    expect(kind.elementAt(model, ['name'])).toBeUndefined();
  });

  it('is exported to files named after the document', async () => {
    const [file] = await kind.exporters[0]!.export(model, { baseName: 'order' });
    expect(file).toMatchObject({ name: 'order.mmd' });
    expect(file!.content).toMatch(/stateDiagram-v2/);
  });
});

it('places the transitions that the layout leaves out', () => {
  const { kind, model } = openDocument(backwards, registry);
  expect([...kind.layout(model).elements.keys()].sort()).toEqual(['a', 'again', 'b', 'go', 'undo']);
  expect(kind.serialize(model)).toBe(backwards);
});

it('creates a saga that opens again', () => {
  const kind = registry.get('saga')!;
  const text = kind.serialize(kind.create('New'));
  expect(openDocument(text, registry).kind).toBe(kind);
});

it('refuses a broken saga with the place in the text', () => {
  const error = refusal(unmarked.replace('type: end', 'type: nowhere'));
  expect(error.message).toMatch(/^nodes\[4\]\.type must be one of/);
  expect(error.range).toMatchObject({ line: 32 });
});

it('refuses a saga of a newer version', () => {
  expect(refusal(unmarked.replace('version: 3', 'version: 4'))).toBeInstanceOf(DiagramVersionError);
});
