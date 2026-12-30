// Notes and frames of a class diagram in the editor: axe on them, the search and the problems.
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DocumentRegistry } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { describeKindA11y } from '../../testing/kind-a11y';
import { classDiagramEditor } from './class-diagram-editor';

const SAMPLE = `kind: class-diagram
version: 1
name: Orders
packages:
  - { id: domain, name: Domain }
classes:
  - { id: order, name: Order, package: domain }
  - { id: line, name: Line }
relations:
  - { id: has, kind: composition, from: order, to: line }
annotations:
  - { id: why, type: note, text: Kept for ten years, to: order, color: teal }
  - { id: much, type: note, text: One or more, to: has }
  - { id: lost, type: note, text: Nowhere, to: gone }
  - { id: phase, type: frame, name: Phase 1, around: [domain, line] }
`;

describeKindA11y('notes and frames', classDiagramEditor, [
  { name: 'a class diagram with notes and a frame', text: SAMPLE, shown: '.cx-frame-name' },
]);

describe('notes and frames of a class diagram', () => {
  let element: HTMLElement;

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(classDiagramEditor),
      ],
    });
    element = TestBed.createComponent(Shell).nativeElement;
    document.body.append(element);
    await settle();
    const { kind } = await classDiagramEditor.load();
    const { model } = kind.parse(SAMPLE);
    await TestBed.inject(DocumentRegistry).open(classDiagramEditor, { model, name: 'Orders' });
    await settle();
  });

  afterEach(() => element.remove());

  const names = (selector: string) =>
    [...element.querySelectorAll(selector)].map((e) => e.getAttribute('aria-label'));

  it('are named with the classes, packages and relations they are of', () => {
    expect(names('.cx-note')).toEqual([
      'Note on Class Order, in package Domain: Kept for ten years',
      'Note on Composition from Order to Line: One or more',
      'Note: Nowhere, 1 error',
    ]);
    expect(names('.cx-frame')).toEqual(['Frame Phase 1, around Package Domain; Class Line']);
  });

  it('are found by the search', async () => {
    const press = (target: Element, key: string, init: KeyboardEventInit = {}) =>
      target.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
      );
    press(document.body, 'f', { ctrlKey: true });
    await settle();
    const field = element.querySelector<HTMLInputElement>('cx-find input')!;
    const selected = TestBed.inject(DocumentRegistry).active()!.injector.get(Selection);

    for (const [text, id] of [
      ['ten years', 'why'],
      ['phase', 'phase'],
    ] as const) {
      field.value = text;
      field.dispatchEvent(new Event('input'));
      await settle();
      press(field, 'Enter');
      await settle();
      expect(selected.ids()).toEqual([id]);
    }
  });
});
