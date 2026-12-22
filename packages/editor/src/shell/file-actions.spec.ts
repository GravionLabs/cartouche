import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DocumentRegistry } from '../documents/document-registry';
import { provideEditorKinds } from '../documents/editor-kind';
import { addBox, boxEditor, type Boxes } from '../documents/testing-kind';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { FileActions } from './file-actions';

describe('FileActions', () => {
  it('fills Save with the main color only while the document has unsaved changes', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: new MemoryHost() }, provideEditorKinds(boxEditor)],
    });
    const registry = TestBed.inject(DocumentRegistry);
    const fixture = TestBed.createComponent(FileActions);
    const settle = () => TestBed.inject(ApplicationRef).whenStable();
    const save = () =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[data-file=save]')!;
    const filled = () => !save().classList.contains('hx-button-text');

    await registry.create(boxEditor);
    await settle();
    expect(filled()).toBe(false);

    const store = registry.active()!.store;
    store.apply((model) => addBox('one')(model as Boxes));
    await settle();
    expect(filled()).toBe(true);
    expect(save().classList).not.toContain('hx-button-secondary');

    store.undo();
    await settle();
    expect(filled()).toBe(false);
  });
});
