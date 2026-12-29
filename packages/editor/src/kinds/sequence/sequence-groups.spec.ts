import { TestBed } from '@angular/core/testing';
import {
  parseSequenceDiagram,
  sequenceDiagramKind,
  type SequenceDiagram,
} from '@gravionlabs/cartouche-uml';
import { DocumentRegistry } from '../../documents/document-registry';
import type { DocumentStore } from '../../documents/document-store';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { removeElements } from './edits';
import { sequenceEditor } from './index';
import { SAMPLE } from './testing';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const groupOf = (...ids: string[]) =>
  `groups:\n  - id: shop\n    name: Shop\n    color: teal\n    participants:\n${ids.map((id) => `      - ${id}\n`).join('')}messages:\n`;

describe('groups of participants in the editor', () => {
  it('are drawn behind the fragments and kept on saving', async () => {
    TestBed.configureTestingModule({ providers: [{ provide: HOST, useValue: new MemoryHost() }] });
    const model = parseSequenceDiagram(SAMPLE.replace('messages:\n', groupOf('b', 'c')));
    const open = await TestBed.inject(DocumentRegistry).open(sequenceEditor, {
      model,
      name: 'Sample',
    });
    const store = open.store as DocumentStore<SequenceDiagram>;
    const fixture = TestBed.createComponent(Shell);
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    const boxes = [...element.querySelectorAll<HTMLElement>('.f-group')];
    expect(boxes.map((box) => box.getAttribute('aria-label'))).toEqual([
      'Group Shop: Bob, Carl',
      'Fragment alt [yes] [no]',
    ]);
    expect(boxes[0]!.textContent.trim()).toBe('Shop');
    expect(boxes[0]!.classList).toContain('cx-inert');

    store.apply((before) => removeElements(before, ['c']));
    expect(sequenceDiagramKind.serialize(store.model())).toContain(groupOf('b'));
  });
});
