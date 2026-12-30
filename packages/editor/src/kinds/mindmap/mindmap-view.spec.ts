import { TestBed } from '@angular/core/testing';
import type { AnnotationSupport } from '@gravionlabs/cartouche-format';
import { type MindMap, mindMapKind } from '@gravionlabs/cartouche-mindmap';
import { DOCUMENT_INIT, DocumentStore } from '../../documents/document-store';
import { FoldedBranches } from '../../documents/view-state';
import { MindMapView } from './mindmap-view';

const TEXT = `kind: mindmap
version: 1
name: Trip
root:
  id: trip
  text: Trip
  children:
    - id: travel
      text: Travel
      children:
        - { id: train, text: Train }
    - id: stay
      text: Stay
      children:
        - { id: hotel, text: Hotel }
`;

describe('MindMapView', () => {
  const annotations: AnnotationSupport<MindMap> = {
    list: () => [
      { id: 'note', type: 'note', text: 'By night', to: 'train' },
      { id: 'frame', type: 'frame', around: ['hotel'] },
      { id: 'free', type: 'note', text: 'Soon' },
    ],
    replace: (model) => model,
    targets: () => ['trip', 'travel', 'train', 'stay', 'hotel'],
  };

  it.each([
    ['note', ['stay']],
    ['frame', ['travel']],
    ['free', ['travel', 'stay']],
    ['train', ['stay']],
  ])('unfolds what hides the element of %s', (id, folded) => {
    const { model } = mindMapKind.parse(TEXT);
    const kind = { ...mindMapKind, annotations };
    TestBed.configureTestingModule({
      providers: [
        { provide: DOCUMENT_INIT, useValue: { id: 'd', name: 'Trip', kind, model } },
        DocumentStore,
        FoldedBranches,
        MindMapView,
      ],
    });
    const branches = TestBed.inject(FoldedBranches);
    branches.fold('travel');
    branches.fold('stay');

    TestBed.inject(MindMapView).show([id]);

    expect([...branches.ids()]).toEqual(folded);
  });
});
