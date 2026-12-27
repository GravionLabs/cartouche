import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DocumentRegistry, type OpenDocument } from '../documents/document-registry';
import { boxEditor } from '../documents/testing-kind';
import { Selection, SourceDraft } from '../documents/view-state';
import { CODE_EDITOR_FACTORY, type CodeEditor, type CodeEditorOptions } from './code-editor';
import { SourcePanel } from './source-panel';
import { itemKind } from './testing-yaml-kind';

describe('SourcePanel', () => {
  const editor = {
    setText: vi.fn<CodeEditor['setText']>(),
    showError: vi.fn<CodeEditor['showError']>(),
    mark: vi.fn<CodeEditor['mark']>(),
    scrollTo: vi.fn<CodeEditor['scrollTo']>(),
    reveal: vi.fn<CodeEditor['reveal']>(),
    destroy: vi.fn<CodeEditor['destroy']>(),
  };
  let options: CodeEditorOptions;
  let fixture: ComponentFixture<SourcePanel>;
  let document: OpenDocument;

  const settle = () => TestBed.inject(ApplicationRef).whenStable();

  beforeEach(async () => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: CODE_EDITOR_FACTORY,
          useValue: async (_: HTMLElement, given: CodeEditorOptions) => {
            options = given;
            return editor;
          },
        },
      ],
    });
    const module = await boxEditor.load();
    document = await TestBed.inject(DocumentRegistry).create({
      id: itemKind.id,
      label: itemKind.label,
      filePatterns: itemKind.filePatterns,
      load: async () => ({ ...module, kind: itemKind }),
    });
    fixture = TestBed.createComponent(SourcePanel);
    fixture.componentRef.setInput('document', document);
    await settle();
  });

  it('marks and shows the selected element, and selects the one at the cursor', async () => {
    const selection = document.injector.get(Selection);

    selection.set(['b']);
    await settle();

    expect(editor.mark).toHaveBeenLastCalledWith([expect.objectContaining({ line: 4 })]);
    expect(editor.scrollTo).toHaveBeenCalledOnce();

    options.onCursor(2, 5);
    await settle();

    expect(selection.ids()).toEqual(['a']);
    expect(editor.mark).toHaveBeenLastCalledWith([expect.objectContaining({ line: 2 })]);
    // The text does not move for a selection made in it.
    expect(editor.scrollTo).toHaveBeenCalledOnce();
  });

  it('says that comments are not kept, and where an invalid text is wrong', async () => {
    const element: HTMLElement = fixture.nativeElement;
    expect(element.textContent).not.toContain('Comments are not kept');

    options.onChange('# mine\nitems: 1\n');
    options.onBlur();
    await settle();

    expect(element.textContent).toContain('Comments are not kept');
    expect(element.textContent).toContain('items must be a list');
    element.querySelector<HTMLButtonElement>('.where')!.click();
    expect(editor.reveal).toHaveBeenCalledWith(2, 1);
    expect(editor.showError).toHaveBeenLastCalledWith(expect.objectContaining({ line: 2 }));
  });

  it('says whether text waits, also after it is gone', async () => {
    const draft = document.injector.get(SourceDraft);
    const model = () => document.store.model();
    expect(draft.waits(model())).toBe(false);

    options.onChange('items: 1\n');
    expect(draft.waits(model())).toBe(true);
    options.onBlur();
    expect(draft.waits(model())).toBe(true);

    fixture.destroy();

    expect(draft.unapplied).toBeNull();
    expect(draft.waits(model())).toBe(true);
  });

  it('does not warn about the schema line, but about any other comment beside it', async () => {
    const element: HTMLElement = fixture.nativeElement;
    const line = '# yaml-language-server: $schema=a.json';
    const text = `${line}\n${itemKind.serialize(itemKind.create(''))}`;

    options.onChange(text);
    options.onBlur();
    await settle();

    expect(element.textContent).not.toContain('Comments are not kept');
    expect(document.store.schemaLine()).toBe(line);

    options.onChange(`${text}# mine\n`);
    options.onBlur();
    await settle();

    expect(element.textContent).toContain('Comments are not kept');
  });

  it('shows a schema line that came from outside', async () => {
    document.store.takeOverSchemaLine('# yaml-language-server: $schema=a.json');
    await settle();

    expect(editor.setText).toHaveBeenLastCalledWith(document.store.fileText());
    expect(document.store.fileText()).toMatch(/^# yaml/);
  });

  it('removes the editor with the panel', () => {
    fixture.destroy();

    expect(editor.destroy).toHaveBeenCalledOnce();
  });
});
