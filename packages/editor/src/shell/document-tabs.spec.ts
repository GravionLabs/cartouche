import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DocumentRegistry, type OpenDocument } from '../documents/document-registry';
import type { DocumentStore } from '../documents/document-store';
import { addBox, boxEditor, type Boxes } from '../documents/testing-kind';
import { MemoryHost } from '../host/memory-host';
import { HOST } from '../host/host-token';
import { DocumentTabs } from './document-tabs';

describe('DocumentTabs', () => {
  let registry: DocumentRegistry;
  let host: MemoryHost;
  let element: HTMLElement;
  let documents: OpenDocument[];

  beforeEach(async () => {
    host = new MemoryHost();
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: host }],
    });
    registry = TestBed.inject(DocumentRegistry);
    documents = [await registry.create(boxEditor), await registry.create(boxEditor)];
    const fixture = TestBed.createComponent(DocumentTabs);
    element = fixture.nativeElement;
    document.body.append(element);
    await settle();
  });

  afterEach(() => element.remove());

  const settle = () => TestBed.inject(ApplicationRef).whenStable();
  const tabs = () => [...element.querySelectorAll<HTMLElement>('[role=tab]')];
  const names = () => tabs().map((tab) => tab.textContent?.trim());
  const edit = async (document: OpenDocument) => {
    (document.store as DocumentStore<Boxes>).apply(addBox('c'));
    await settle();
  };
  const press = async (key: string) => {
    const focused = document.activeElement as HTMLElement;
    focused.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await settle();
  };
  const focusActive = () =>
    tabs()
      .find((tab) => tab.tabIndex === 0)!
      .focus();

  it('shows the name of each document and marks unsaved changes', async () => {
    expect(names()).toEqual(['Untitled', 'Untitled 2']);
    const marked = () =>
      tabs().map((tab) => !!tab.getAttribute('aria-label')?.includes('unsaved changes'));
    expect(marked()).toEqual([false, false]);

    await edit(documents[0]!);

    expect(marked()).toEqual([true, false]);
  });

  const titles = () => tabs().map((tab) => tab.title);
  const saveAs = async (document: OpenDocument, name: string, location?: string) => {
    document.store.markSaved(document.store.model(), name, { name, location });
    await settle();
  };

  it('says in the tooltip where the file is, and the name where no one does', async () => {
    expect(titles()).toEqual(['Untitled', 'Untitled 2']);

    await saveAs(documents[0]!, 'a.uml.yaml', '~/shop/a.uml.yaml');
    await saveAs(documents[1]!, 'b.uml.yaml');

    expect(titles()).toEqual(['~/shop/a.uml.yaml', 'b.uml.yaml']);
    expect(names()).toEqual(['a.uml.yaml', 'b.uml.yaml']);
  });

  it('shows the folder of tabs with the same name, as long as there are several', async () => {
    await saveAs(documents[0]!, 'model.uml.yaml', '~/shop/model.uml.yaml');
    await saveAs(documents[1]!, 'model.uml.yaml', 'C:\\work\\billing\\model.uml.yaml');

    expect(names()).toEqual(['shop/model.uml.yaml', 'billing/model.uml.yaml']);

    registry.close(documents[1]!.id);
    await settle();
    expect(names()).toEqual(['model.uml.yaml']);
  });

  it('shows as many folders as tell files of the same name apart', async () => {
    await saveAs(documents[0]!, 'model.uml.yaml', '~/shop/docs/model.uml.yaml');
    await saveAs(documents[1]!, 'model.uml.yaml', '~/billing/docs/model.uml.yaml');

    expect(names()).toEqual(['shop/docs/model.uml.yaml', 'billing/docs/model.uml.yaml']);
  });

  it('shows only the name of files that do not say where they are', async () => {
    await saveAs(documents[0]!, 'model.uml.yaml');
    await saveAs(documents[1]!, 'model.uml.yaml');

    expect(names()).toEqual(['model.uml.yaml', 'model.uml.yaml']);
  });

  it('changes the tab with a click and with the keyboard', async () => {
    tabs()[0]!.click();
    await settle();
    expect(registry.active()).toBe(documents[0]);

    focusActive();
    await press('ArrowRight');
    expect(registry.active()).toBe(documents[1]);
    await press('Home');
    expect(registry.active()).toBe(documents[0]);
  });

  it('closes an unchanged document with Delete without asking', async () => {
    focusActive();
    await press('Delete');

    expect(registry.documents()).toEqual([documents[0]]);
    expect(names()).toEqual(['Untitled']);
    expect(host.questions).toEqual([]);
  });

  it('asks before it closes a changed document, and keeps it unless told to discard', async () => {
    await edit(documents[1]!);
    focusActive();

    await press('Delete');
    expect(host.questions).toHaveLength(1);
    expect(host.questions[0]?.message).toContain('"Untitled 2" has unsaved changes');
    expect(registry.documents()).toHaveLength(2);
    expect(document.activeElement).toBe(tabs()[1]);

    host.answerNext('cancel');
    await press('Delete');
    expect(registry.documents()).toHaveLength(2);

    host.answerNext('discard');
    await press('Delete');
    expect(registry.documents()).toEqual([documents[0]]);
    expect(document.activeElement).toBe(tabs()[0]);
  });

  it('asks only once while a question is open', async () => {
    await edit(documents[1]!);
    let answer!: (id: string) => void;
    const confirm = vi
      .spyOn(host, 'confirm')
      .mockReturnValue(new Promise((resolve) => (answer = resolve)));
    focusActive();

    await press('Delete');
    focusActive();
    await press('Delete');
    expect(confirm).toHaveBeenCalledOnce();

    answer('discard');
    await settle();
    expect(registry.documents()).toEqual([documents[0]]);
  });

  it('puts the dot of unsaved changes where the close button is', async () => {
    const dots = () => tabs().map((tab) => tab.querySelector('.hx-tab-bar-modified'));
    expect(dots()).toEqual([null, null]);

    await edit(documents[1]!);

    const slot = tabs()[1]!.querySelector('.hx-tab-bar-slot')!;
    expect(dots()).toEqual([null, slot.querySelector('.hx-tab-bar-modified')]);
    // The close button lies in its own cell of the grid, beside the tab, not in the slot.
    const closeCell = element.querySelectorAll<HTMLElement>('.hx-tab-bar-close-cell')[1];
    expect(closeCell).toBeInstanceOf(HTMLElement);
    expect(closeCell!.querySelector('.hx-tab-bar-close')).toBeInstanceOf(HTMLElement);
    // The slot is there without changes too, so that a tab keeps its width.
    expect(tabs()[0]!.querySelector('.hx-tab-bar-slot')).not.toBeNull();
  });
});
