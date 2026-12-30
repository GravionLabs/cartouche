import type { ClassDiagram } from '@gravionlabs/cartouche-uml';
import type { DiagramEditorKind } from '../../documents/editor-kind';
import { CLASS_SAMPLES } from './samples';

/**
 * The editor of class diagrams. Its components and the functions of the kind are a chunk that is
 * loaded with the first document; `id`, `label`, `filePatterns` and
 * `imports` repeat those of the kind and its importers.
 */
export const classDiagramEditor: DiagramEditorKind<ClassDiagram> = {
  id: 'class-diagram',
  label: 'class diagram',
  filePatterns: ['*.uml.yaml', '*.uml.json'],
  imports: [
    { label: 'Mermaid', patterns: ['*.mmd', '*.mermaid'] },
    { label: 'PlantUML', patterns: ['*.puml', '*.plantuml'] },
    { label: 'C#', patterns: ['*.cs'] },
  ],
  load: () => import('./class-diagram-module').then((m) => m.classDiagramModule),
  description: 'Classes, their members and relations, in packages.',
  samples: CLASS_SAMPLES,
};
