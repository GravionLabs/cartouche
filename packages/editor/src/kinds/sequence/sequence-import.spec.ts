import { TestBed } from '@angular/core/testing';
import { DocumentRegistry } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { DocumentFiles } from '../../shell/document-files';
import { classDiagramEditor } from '../class/class-diagram-editor';
import { sequenceEditor } from './index';

describe('sequence diagram editor, files of other tools', () => {
  it.each([
    ['class-diagram', 'class A'],
    ['sequence-diagram', 'A -> B : hi'],
  ])('opens a *.puml file as a %s by its content', async (id, line) => {
    const host = new MemoryHost({ files: { 'a.puml': `@startuml\n${line}\n@enduml` } });
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: host },
        // Class diagrams first: they are what a file gets whose content says nothing.
        provideEditorKinds(classDiagramEditor, sequenceEditor),
      ],
    });
    host.pickNext('a.puml');

    await TestBed.inject(DocumentFiles).open();

    await vi.waitFor(() =>
      expect(TestBed.inject(DocumentRegistry).active()?.store.kind.id).toBe(id),
    );
  });
});
