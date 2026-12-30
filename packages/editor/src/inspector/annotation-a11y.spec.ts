/**
 * axe and the size of the targets on the inspector of notes and frames, beside `a11y.spec.ts`, which
 * would outgrow its size with these views.
 */
import { classDiagramEditor } from '../kinds/class/class-diagram-editor';
import { SAMPLE } from '../testing/a11y-samples';
import { describeKindA11y, type KindView } from '../testing/kind-a11y';

/** The class sample with a note and a frame. */
const ANNOTATED = `${SAMPLE}annotations:
  - { id: why, type: note, text: Why, to: line }
  - { id: phase, type: frame, name: Phase, around: [line] }
`;

const view = (name: string, shown: string, ...selected: string[]): KindView => ({
  name,
  text: ANNOTATED,
  shown: `cx-annotation-inspector ${shown}`,
  selected,
});

describeKindA11y('notes and frames', classDiagramEditor, [
  view('the inspector of a note', 'textarea', 'why'),
  view('the inspector of a frame', '[name=add]', 'phase'),
  view('the inspector of several notes and frames', 'cx-color-swatches', 'why', 'phase'),
]);
