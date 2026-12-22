import { classDiagramKind, type ClassDiagram } from '@gravionlabs/cartouche-uml';
import type { DiagramEditorKind } from '../../documents/editor-kind';

/** The editor of class diagrams; its components are a chunk that is loaded with the first document. */
export const classDiagramEditor: DiagramEditorKind<ClassDiagram> = {
  kind: classDiagramKind,
  load: () => import('./class-diagram-module').then((m) => m.classDiagramModule),
  description: 'Classes, their members and relations, in packages.',
  sample: { name: 'Orders', load: () => import('./class-sample').then((m) => m.CLASS_SAMPLE) },
};
