import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { parseSequenceDiagram } from '@gravionlabs/cartouche-uml';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { sequenceEditor } from './index';
import { searchableSequenceElements } from './sequence-search';
import { SAMPLE } from './testing';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const MODEL = parseSequenceDiagram(`${SAMPLE}notes:
  - on: b
    after: first
    text: Remember
`);

describe('finding an element of a sequence diagram', () => {
  let element: HTMLElement;
  let open: OpenDocument;

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(sequenceEditor),
      ],
    });
    const registry = TestBed.inject(DocumentRegistry);
    element = TestBed.createComponent(Shell).nativeElement;
    document.body.appendChild(element);
    await settle();
    open = await registry.open(sequenceEditor, { model: MODEL, name: 'Sample' });
    await settle();
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true, cancelable: true }),
    );
    await settle();
  });

  afterEach(() => element.remove());

  const field = () => element.querySelector<HTMLInputElement>('cx-find input')!;

  it.each([
    ['ALICE', 'a'],
    ['hello', 'first'],
    ['YES', '@messages[2]'],
    ['no', '@messages[2]'],
    ['store', 'other'],
    ['remem', '@notes[0]'],
  ])('finds %s', async (text, id) => {
    field().value = text;
    field().dispatchEvent(new Event('input'));
    await settle();
    expect(element.querySelector('cx-find [role=status]')!.textContent!.trim()).toBe('1 hit');

    field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();

    expect(open.injector.get(Selection).ids()).toEqual([id]);
  });

  it('goes from the participants down the messages to the notes', () => {
    expect(searchableSequenceElements(MODEL).map(({ id }) => id)).toEqual([
      'a',
      'b',
      'c',
      'first',
      'second',
      '@messages[2]',
      'inside',
      'other',
      'last',
      '@notes[0]',
    ]);
  });
});
