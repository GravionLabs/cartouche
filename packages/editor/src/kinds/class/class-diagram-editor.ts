import type { ClassDiagram } from '@gravionlabs/cartouche-uml';
import type { DiagramEditorKind } from '../../documents/editor-kind';

/**
 * The editor of class diagrams. Its components and the functions of the kind are a chunk that is
 * loaded with the first document; `id`, `label` and `filePatterns` repeat those of the kind.
 */
export const classDiagramEditor: DiagramEditorKind<ClassDiagram> = {
  id: 'class-diagram',
  label: 'class diagram',
  filePatterns: ['*.uml.yaml', '*.uml.json'],
  load: () => import('./class-diagram-module').then((m) => m.classDiagramModule),
  description: 'Classes, their members and relations, in packages.',
  sample: { name: 'Orders', load: () => import('./class-sample').then((m) => m.CLASS_SAMPLE) },
};
