import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { type ClassDiagram, parseClassDiagram } from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { classDiagramEditor } from './class-diagram-editor';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const SAMPLE = `kind: class-diagram
version: 1
name: Orders
classes:
  - { id: order, name: Order, color: blue, position: { x: 0, y: 0 } }
  - { id: line, name: Line, position: { x: 0, y: 300 } }
  - { id: clock, name: Clock, position: { x: 500, y: 0 } }
relations:
  - { id: has, kind: composition, from: order, to: line }
  - { id: reads, kind: dependency, from: order, to: clock }
`;

describe('copy and paste of classes', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let registry: DocumentRegistry;
  let document_: OpenDocument;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(classDiagramEditor),
      ],
    });
    registry = TestBed.inject(DocumentRegistry);
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    // Events of the document reach the listeners only while the editor is part of it.
    document.body.append(element);
    document_ = await registry.open(classDiagramEditor, {
      model: parseClassDiagram(SAMPLE),
      name: 'Orders',
    });
    await settle();
    const canvas = fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
    await vi.waitUntil(() => canvas['rendered'](), { timeout: 4000 });
  });

  afterEach(() => element.remove());

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  const model = () => document_.store.model() as ClassDiagram;
  const selection = () => document_.injector.get(Selection);
  const select = async (...ids: string[]) => {
    selection().set(ids);
    await settle();
  };
  const names = () => model().classes.map((c) => c.name);

  /** As the browser sends it; `text` is what the clipboard holds. */
  async function clipboard(
    type: 'copy' | 'cut' | 'paste',
    text = '',
    target: Element = document.body,
  ) {
    let data = text;
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', {
      value: { getData: () => data, setData: (_: string, value: string) => (data = value) },
    });
    target.dispatchEvent(event);
    await settle();
    return { text: data, handled: event.defaultPrevented };
  }
  const key = async (name: string, target: Element = document.body) => {
    const event = new KeyboardEvent('keydown', {
      key: name,
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    target.dispatchEvent(event);
    await settle();
    return event.defaultPrevented;
  };

  it('copies the selection as a class diagram, without the relations that leave it', async () => {
    await select('order', 'line');
    const { text, handled } = await clipboard('copy');

    expect(handled).toBe(true);
    const copy = parseClassDiagram(text);
    expect(copy.classes.map((c) => c.id)).toEqual(['order', 'line']);
    expect(copy.relations.map((r) => r.id)).toEqual(['has']);
    expect(document_.store.canUndo()).toBe(false);
  });

  it('leaves the clipboard alone without a selected class', async () => {
    expect(await clipboard('copy', 'kept')).toEqual({ text: 'kept', handled: false });
  });

  it('pastes new classes beside the originals, selected, in one undo step', async () => {
    await select('order', 'line');
    const { text } = await clipboard('copy');
    const before = model();
    await clipboard('paste', text);

    expect(names()).toEqual(['Order', 'Line', 'Clock', 'Order', 'Line']);
    expect(model().classes[3]!.color).toBe('blue');
    expect(model().relations).toHaveLength(3);
    expect(selection().ids()).toEqual([
      model().classes[3]!.id,
      model().classes[4]!.id,
      model().relations[2]!.id,
    ]);
    expect(element.querySelectorAll('.f-node.f-selected')).toHaveLength(2);
    document_.store.undo();
    expect(model()).toBe(before);
    expect(document_.store.canUndo()).toBe(false);
  });

  it('cuts the classes with their relations and pastes them again', async () => {
    await select('order', 'line');
    const { text } = await clipboard('cut');

    expect(names()).toEqual(['Clock']);
    expect(model().relations).toEqual([]);
    expect(selection().ids()).toEqual([]);

    await clipboard('paste', text);
    expect(names()).toEqual(['Clock', 'Order', 'Line']);
    expect(model().relations).toHaveLength(1);
  });

  it('duplicates with Mod+D, without the clipboard', async () => {
    await select('clock');

    expect(await key('d')).toBe(true);
    expect(names()).toEqual(['Order', 'Line', 'Clock', 'Clock']);
    expect(selection().ids()).toEqual([model().classes[3]!.id]);
  });

  it('changes nothing for other text, and says so only for text like Cartouche', async () => {
    const before = model();
    for (const text of ['hello', 'kind: deployment\nname: x', '- a\n- b']) {
      await clipboard('paste', text);
    }
    expect(document_.store.notice()).toBeNull();

    await clipboard('paste', 'kind: sequence-diagram\nversion: 1\nname: x');
    expect(document_.store.notice()).toContain('Nothing was pasted. kind must be "class-diagram"');
    await clipboard('paste', '{"kind": "class-diagram", "version": 9}');
    expect(document_.store.notice()).toContain('format version 9');
    expect(model()).toBe(before);
  });

  it('keeps the keys of a text field', async () => {
    await select('order');
    const field = document.createElement('input');
    element.append(field);
    field.focus();

    expect(await clipboard('copy', 'typed', field)).toEqual({ text: 'typed', handled: false });
    expect((await clipboard('cut', '', field)).handled).toBe(false);
    expect((await clipboard('paste', 'kind: class-diagram', field)).handled).toBe(false);
    expect(await key('d', field)).toBe(false);
    expect(document_.store.canUndo()).toBe(false);
  });

  it('keeps the keys of a source editor', async () => {
    await select('order');
    const editor = document.createElement('div');
    editor.setAttribute('contenteditable', 'true');
    editor.tabIndex = 0;
    element.append(editor);
    editor.focus();

    expect((await clipboard('cut', '', editor)).handled).toBe(false);
    expect(names()).toContain('Order');
  });

  it('takes the events an unfocused field gets, as VS Code sends them', async () => {
    const field = document.createElement('input');
    element.append(field);
    field.focus();
    field.blur();
    await select('order', 'line');

    const { text, handled } = await clipboard('copy', 'old', field);
    expect(handled).toBe(true);
    expect(parseClassDiagram(text).classes.map((c) => c.id)).toEqual(['order', 'line']);
    expect((await clipboard('cut', '', field)).handled).toBe(true);
    expect(names()).toEqual(['Clock']);
    await select('clock');
    expect((await clipboard('paste', text, field)).handled).toBe(true);
    expect(names()).toEqual(['Clock', 'Order', 'Line']);
  });

  it('takes away the notice of a rejected paste after one that works, and no other', async () => {
    await select('clock');
    const { text } = await clipboard('copy');

    await clipboard('paste', 'kind: sequence-diagram\nversion: 1\nname: x');
    expect(document_.store.notice()).not.toBeNull();
    await clipboard('paste', text);
    expect(document_.store.notice()).toBeNull();

    document_.store.setNotice('Reopened.');
    await clipboard('paste', text);
    expect(document_.store.notice()).toBe('Reopened.');
  });

  it('does not act behind a modal that is no dialog element, like the command palette', async () => {
    await select('order');
    const modal = document.body.appendChild(document.createElement('div'));
    modal.setAttribute('aria-modal', 'true');
    modal.tabIndex = -1;
    modal.focus();
    const before = model();

    expect(await clipboard('copy', 'kept', modal)).toEqual({ text: 'kept', handled: false });
    expect((await clipboard('cut', 'kept', modal)).handled).toBe(false);
    expect((await clipboard('paste', SAMPLE, modal)).handled).toBe(false);
    await key('a', modal);
    expect(selection().ids()).toEqual(['order']);
    modal.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(selection().ids()).toEqual(['order']);
    expect(model()).toBe(before);
    modal.remove();
  });

  it('copies but neither cuts nor pastes while the document is locked', async () => {
    await select('order');
    document_.store.lock();

    const { text } = await clipboard('copy');
    expect(parseClassDiagram(text).classes).toHaveLength(1);
    await clipboard('cut');
    await clipboard('paste', text);
    expect(names()).toEqual(['Order', 'Line', 'Clock']);
    expect(selection().ids()).toEqual(['order']);
  });
});
