// Every kind whose model has notes and frames (ADR 0975) shows them on its canvas, adds and deletes them.
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { NoteAnnotation } from '@gravionlabs/cartouche-format';
import { GridPreference } from '../canvas/grid-preference';
import { DocumentRegistry } from '../documents/document-registry';
import { type DiagramEditorKind, provideEditorKinds } from '../documents/editor-kind';
import { Selection } from '../documents/view-state';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { Shell } from '../shell/shell';
import { activityDiagramEditor } from './activity/activity-diagram-editor';
import { c4DiagramEditor } from './c4/c4-diagram-editor';
import { classDiagramEditor } from './class/class-diagram-editor';
import { componentDiagramEditor } from './component/component-diagram-editor';
import { deploymentDiagramEditor } from './deployment/deployment-diagram-editor';
import { dataFlowDiagramEditor } from './dfd/dfd-diagram-editor';
import { erDiagramEditor } from './er/er-diagram-editor';
import { flowchartEditor } from './flowchart/flowchart-editor';
import { mindMapEditor } from './mindmap/mindmap-editor';
import { sequenceEditor } from './sequence';
import { stateDiagramEditor } from './state/state-diagram-editor';
import { useCaseDiagramEditor } from './use-case/use-case-diagram-editor';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const EDITORS: readonly DiagramEditorKind[] = [
  activityDiagramEditor,
  c4DiagramEditor,
  classDiagramEditor,
  componentDiagramEditor,
  dataFlowDiagramEditor,
  deploymentDiagramEditor,
  erDiagramEditor,
  flowchartEditor,
  mindMapEditor,
  sequenceEditor,
  stateDiagramEditor,
  useCaseDiagramEditor,
] as readonly DiagramEditorKind[];

describe('notes and frames on the canvas of every kind that has them', () => {
  let element: HTMLElement | undefined;

  afterEach(() => element?.remove());

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };

  it.each(EDITORS.map((editor) => [editor.label, editor] as const))('%s', async (_, editor) => {
    const { kind } = await editor.load();
    const support = kind.annotations;
    // A kind without them has nothing to show, and nothing is missed.
    if (!support) return;
    const { model } = kind.parse(await editor.samples![0]!.load());
    const [first, second] = support.targets(model);
    const annotated = support.replace(model, [
      { id: 'test-note', type: 'note', text: 'Because', to: first! },
      { id: 'test-frame', type: 'frame', name: 'Phase 1', around: [first!, second!] },
    ]);
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: new MemoryHost() }, provideEditorKinds(editor)],
    });
    element = TestBed.createComponent(Shell).nativeElement as HTMLElement;
    document.body.append(element);
    await settle();
    await TestBed.inject(DocumentRegistry).open(editor, { model: annotated, name: 'Annotated' });
    await settle();

    const label = (selector: string) =>
      element!.querySelector(selector)?.getAttribute('aria-label');
    // By its name, not by its id.
    expect(label('.cx-note')).toMatch(/^Note on .+: Because$/);
    expect(label('.cx-note')).not.toContain(`on ${first}:`);
    expect(label('.cx-frame')).toMatch(/^Frame Phase 1, around .+; .+$/);
  });

  it.each(EDITORS.map((editor) => [editor.label, editor] as const))(
    'are added, and deleted with the key: %s',
    async (_, editor) => {
      const { kind } = await editor.load();
      const support = kind.annotations;
      if (!support) return;
      const { model } = kind.parse(await editor.samples![0]!.load());
      // The last one, as the first may be one that is never deleted.
      const target = support.targets(model).at(-1)!;
      TestBed.configureTestingModule({
        providers: [{ provide: HOST, useValue: new MemoryHost() }, provideEditorKinds(editor)],
      });
      element = TestBed.createComponent(Shell).nativeElement as HTMLElement;
      document.body.append(element);
      await settle();
      const opened = await TestBed.inject(DocumentRegistry).open(editor, { model, name: 'Sample' });
      const { store } = opened;
      const selection = opened.injector.get(Selection);
      await vi.waitUntil(() => element!.querySelector('.f-node'), { timeout: 4000 });
      await settle();
      const press = async (key: string, init: KeyboardEventInit = {}) => {
        await settle();
        element!
          .querySelector('f-flow')!
          .dispatchEvent(
            new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
          );
        await settle();
      };

      selection.set([target]);
      await press('t');
      expect(support.list(store.model())).toMatchObject([{ type: 'note', to: target }]);
      const [note] = selection.ids();
      expect(element.querySelector('.cx-note')!.getAttribute('data-cx-id')).toBe(note);
      selection.set([target]);
      await press('F', { shiftKey: true });
      expect(support.list(store.model())).toMatchObject([
        { type: 'note', to: target },
        { type: 'frame', around: [target] },
      ]);
      const [frame] = selection.ids();
      const annotated = store.model();

      // The note stays and its element is gone, with the frame that was around it alone.
      selection.set([target]);
      await press('Delete');
      expect(support.targets(store.model())).not.toContain(target);
      const left = support.list(store.model());
      // A linked note goes too where the kind has no others.
      const { to: _to, ...free } = support.list(annotated)[0] as NoteAnnotation;
      expect(left).toStrictEqual(support.linkedNotesOnly ? [] : [free]);
      store.undo();
      expect(store.model()).toBe(annotated);

      // Together with the element, which is one step.
      selection.set([target, note!, frame!]);
      await press('Delete');
      expect(support.list(store.model())).toEqual([]);
      expect(support.targets(store.model())).not.toContain(target);
      store.undo();
      expect(store.model()).toBe(annotated);

      // Alone.
      selection.set([note!, frame!]);
      await press('Backspace');
      expect(support.list(store.model())).toEqual([]);
      expect(support.targets(store.model())).toContain(target);
      store.undo();
      expect(store.model()).toBe(annotated);
    },
  );

  /** Opens the first sample with a note on its first node and a frame around it. */
  async function openAnnotated(editor: DiagramEditorKind) {
    const { kind } = await editor.load();
    const support = kind.annotations!;
    const { model } = kind.parse(await editor.samples![0]!.load());
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: new MemoryHost() }, provideEditorKinds(editor)],
    });
    element = TestBed.createComponent(Shell).nativeElement as HTMLElement;
    document.body.append(element);
    await settle();
    const opened = await TestBed.inject(DocumentRegistry).open(editor, { model, name: 'Sample' });
    const { store } = opened;
    const selection = opened.injector.get(Selection);
    await vi.waitUntil(() => element!.querySelector('.f-node'), { timeout: 4000 });
    await settle();
    const targets = support.targets(model);
    const target = [...element.querySelectorAll<HTMLElement>('.f-node')]
      .map((node) => node.dataset['cxId']!)
      .find((id) => targets.includes(id))!;
    store.apply((before) =>
      support.replace(before, [
        { id: 'test-note', type: 'note', text: 'Because', to: target },
        { id: 'test-frame', type: 'frame', name: 'Phase 1', around: [target] },
      ]),
    );
    await settle();
    const annotated = store.model();
    const at = (id: string) => {
      const { x, y } = kind.layout(store.model()).elements.get(id)!;
      return { x, y };
    };
    const press = async (type: string, key: string, init: KeyboardEventInit = {}) => {
      element!
        .querySelector('f-flow')!
        .dispatchEvent(
          new KeyboardEvent(type, { key, code: key, bubbles: true, cancelable: true, ...init }),
        );
      await settle();
    };
    const said = () => document.querySelector('body > [aria-live="polite"]')?.textContent ?? '';
    const before = new Map(['test-note', target].map((id) => [id, at(id)]));
    const right = (id: string, by: number) => ({
      x: before.get(id)!.x + by,
      y: before.get(id)!.y,
    });
    const gap = TestBed.inject(GridPreference).gap();
    return { store, support, selection, annotated, at, press, said, right, gap, target };
  }

  const placedByKind: readonly DiagramEditorKind[] = [
    mindMapEditor,
    sequenceEditor,
  ] as readonly DiagramEditorKind[];
  const named = (editors: readonly DiagramEditorKind[]) =>
    editors.map((editor) => [editor.label, editor] as const);

  it.each(named(placedByKind))('stay where they are: %s', async (_, editor) => {
    const { store, selection, annotated, press } = await openAnnotated(editor);
    for (const id of ['test-note', 'test-frame']) {
      selection.set([id]);
      await settle();
      await press('keydown', 'ArrowRight', { altKey: true });
      await press('keydown', ' ');
      await press('keydown', 'ArrowRight');
      await press('keyup', ' ');
    }
    expect(store.model()).toBe(annotated);
    const fixed = '.cx-note.f-node-dragging-disabled, .cx-frame.f-group-dragging-disabled';
    expect(element!.querySelectorAll(fixed)).toHaveLength(2);
  });

  it.each(named(EDITORS.filter((editor) => !placedByKind.includes(editor))))(
    'are moved with the keys: %s',
    async (_, editor) => {
      const { store, support, selection, annotated, at, press, said, right, gap, target } =
        await openAnnotated(editor);

      // The note and the element of the frame, in one step.
      selection.set(['test-note', 'test-frame']);
      await settle();
      await press('keydown', 'ArrowRight', { altKey: true });
      expect(at('test-note')).toEqual(right('test-note', gap));
      expect(at(target)).toEqual(right(target, gap));
      expect(said()).toBe('2 elements moved right');
      store.undo();
      expect(store.model()).toBe(annotated);
      await settle();

      selection.set(['test-frame']);
      await settle();
      await press('keydown', ' ');
      await press('keydown', 'ArrowRight', { shiftKey: true });
      await press('keyup', ' ');
      expect(at(target)).toEqual(right(target, 50));
      expect(said()).toContain('Frame Phase 1');
      expect(support.list(store.model())).toEqual(support.list(annotated));
      store.undo();
      expect(store.model()).toBe(annotated);
    },
  );

  it.each(EDITORS.map((editor) => [editor.label, editor] as const))(
    'are copied, pasted and cut with their element: %s',
    async (_, editor) => {
      const { kind } = await editor.load();
      const support = kind.annotations;
      if (!support) return;
      const sample = kind.parse(await editor.samples![0]!.load()).model;
      const [root, second] = support.targets(sample);
      // The root of a tree is never cut.
      const [target, other] = editor === mindMapEditor ? [second!, root!] : [root!, second!];
      const model = support.replace(sample, [
        { id: 'its-note', type: 'note', text: 'Because', to: target },
        { id: 'its-frame', type: 'frame', around: [target] },
        { id: 'both', type: 'frame', around: [target, other] },
        { id: 'other-note', type: 'note', text: 'Stays', to: other },
      ]);
      TestBed.configureTestingModule({
        providers: [{ provide: HOST, useValue: new MemoryHost() }, provideEditorKinds(editor)],
      });
      element = TestBed.createComponent(Shell).nativeElement as HTMLElement;
      document.body.append(element);
      await settle();
      const opened = await TestBed.inject(DocumentRegistry).open(editor, { model, name: 'Sample' });
      const { store } = opened;
      const selection = opened.injector.get(Selection);
      await vi.waitUntil(() => element!.querySelector('.f-node'), { timeout: 4000 });
      await settle();
      const clipboard = async (type: 'copy' | 'cut' | 'paste', text = '') => {
        let data = text;
        const event = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(event, 'clipboardData', {
          value: { getData: () => data, setData: (_: string, value: string) => (data = value) },
        });
        document.body.dispatchEvent(event);
        await settle();
        return data;
      };
      const idsOf = (of: unknown) => support.list(of).map(({ id }) => id);

      selection.set([target]);
      const text = await clipboard('copy');
      expect(idsOf(kind.parse(text).model)).toEqual(['its-note', 'its-frame']);
      expect(element.textContent).toMatch(/Copied \d+ [^.]+, 1 note and 1 frame/);

      await clipboard('paste', text);
      const added = support.list(store.model()).slice(4);
      expect(added.map(({ id }) => id)).toEqual(['note-1', 'frame-1']);
      const [note, frame] = added;
      const pasted = note!.type === 'note' ? note!.to! : '';
      expect(support.targets(model)).not.toContain(pasted);
      expect(support.targets(store.model())).toContain(pasted);
      expect(frame).toMatchObject({ around: [pasted] });
      expect(support.list(store.model()).slice(0, 4)).toEqual(support.list(model));
      store.undo();
      expect(store.model()).toBe(model);

      selection.set([target]);
      expect(await clipboard('cut')).toBe(text);
      // The frame around both keeps the other one.
      expect(support.targets(store.model())).not.toContain(target);
      expect(idsOf(store.model())).toEqual(['both', 'other-note']);
      store.undo();
      expect(store.model()).toBe(model);
    },
  );
});
