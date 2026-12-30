/** The context menu on the canvas of every kind, and in the editor of a host that owns the document. */
import { ApplicationRef, type Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DocumentRegistry } from '../documents/document-registry';
import { type DiagramEditorKind, provideEditorKinds } from '../documents/editor-kind';
import { Selection } from '../documents/view-state';
import { CanvasControls } from '../canvas/canvas-controls';
import { ViewMode } from '../canvas/view-mode';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { SessionEditor } from '../shell/session-editor';
import { Shell } from '../shell/shell';
import { CODE_EDITOR_FACTORY } from '../source/code-editor';
import { ACTIVITY_SAMPLES } from './activity/samples';
import { activityDiagramEditor } from './activity/activity-diagram-editor';
import { CLASS_SAMPLES } from './class/samples';
import { classDiagramEditor } from './class/class-diagram-editor';
import { COMPONENT_SAMPLES } from './component/samples';
import { componentDiagramEditor } from './component/component-diagram-editor';
import { deploymentDiagramEditor } from './deployment/deployment-diagram-editor';
import { dataFlowDiagramEditor } from './dfd/dfd-diagram-editor';
import { mindMapEditor } from './mindmap/mindmap-editor';
import { ER_SAMPLES } from './er/samples';
import { erDiagramEditor } from './er/er-diagram-editor';
import { sequenceEditor } from './sequence';
import { SEQUENCE_SAMPLES } from './sequence/samples';
import { STATE_SAMPLES } from './state/samples';
import { stateDiagramEditor } from './state/state-diagram-editor';
import { USE_CASE_SAMPLES } from './use-case/samples';
import { useCaseDiagramEditor } from './use-case/use-case-diagram-editor';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const until = (check: () => void) => vi.waitFor(check, { timeout: 4000 });
const entries = () => [...document.querySelectorAll<HTMLElement>('.hx-menu-item')];
const labels = () => entries().map((item) => item.textContent!.trim());
const entry = (label: string) => entries().find((item) => item.textContent!.trim() === label)!;

/** Right-clicks what is there once it is drawn, and waits for the menu. */
async function rightClick(element: () => Element | null): Promise<void> {
  await until(() => expect(element()).not.toBeNull());
  element()!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  await until(() => expect(entries()).not.toEqual([]));
}

let shown: { destroy(): void; nativeElement: HTMLElement } | undefined;

afterEach(() => {
  shown?.destroy();
  shown?.nativeElement.remove();
  shown = undefined;
});

function create<T>(component: Type<T>): HTMLElement {
  const fixture = TestBed.createComponent(component);
  shown = fixture;
  document.body.append(fixture.nativeElement);
  return fixture.nativeElement;
}

const KINDS: readonly (readonly [
  DiagramEditorKind,
  { load(): Promise<string> },
  string,
  readonly string[],
])[] = [
  [classDiagramEditor, CLASS_SAMPLES[0]!, '.f-node', []],
  [erDiagramEditor, ER_SAMPLES[0]!, '.f-node', []],
  [
    sequenceEditor,
    SEQUENCE_SAMPLES[0]!,
    '.f-node[data-cx-id]',
    ['Add reference', 'Group', 'Ungroup'],
  ],
  [stateDiagramEditor, STATE_SAMPLES[0]!, '[data-cx-id="new"]', ['Add history']],
  [activityDiagramEditor, ACTIVITY_SAMPLES[0]!, '[data-cx-id="receive"]', []],
  [componentDiagramEditor, COMPONENT_SAMPLES[0]!, '.f-node[data-cx-id]', []],
  [useCaseDiagramEditor, USE_CASE_SAMPLES[0]!, '.f-node', []],
  [
    deploymentDiagramEditor,
    {
      load: async () =>
        'kind: deployment-diagram\nversion: 1\nname: a\nelements:\n  - { id: a, name: A }\n',
    },
    '.f-node',
    [],
  ],
  [
    dataFlowDiagramEditor,
    {
      load: async () =>
        'kind: data-flow-diagram\nversion: 1\nname: a\nelements:\n  - { id: a, name: A }\n',
    },
    '.f-node',
    [],
  ],
];

describe.each(KINDS)('context menu of $id', (editor, sample, node, forSelection) => {
  it('offers what acts on an element and what adds on the canvas, and renames', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: new MemoryHost() }, provideEditorKinds(editor)],
    });
    const registry = TestBed.inject(DocumentRegistry);
    const element = create(Shell);
    const { kind } = await editor.load();
    const opened = await registry.open(editor, {
      model: kind.parse(await sample.load()).model,
      name: 'Sample',
    });
    await TestBed.inject(ApplicationRef).whenStable();
    const adds = opened.commands
      .filter((c) => c.group === 'edit' && c.id !== 'delete' && c.onSelection !== true)
      .map((c) => c.label);

    await rightClick(() => element.querySelector('f-flow'));
    expect(labels()).toEqual([...adds, 'Select all', 'Fit', 'Copy picture']);

    await rightClick(() => element.querySelector(node));
    await until(() => expect(labels()).toContain('Rename'));
    const { annotations } = kind;
    const note = annotations?.linkedNotesOnly ? 'Add linked note' : 'Add note';
    const shared = annotations
      ? [note, 'Add frame', 'Add to frame (needs a frame and an element outside it)']
      : [];
    expect(labels()).toEqual([
      'Rename',
      ...forSelection,
      ...shared,
      'Cut',
      'Copy',
      'Duplicate',
      'Delete',
      'Zoom to selection',
      'Copy picture',
    ]);
    expect(opened.injector.get(Selection).ids()).toHaveLength(1);
    expect(entry('Rename').getAttribute('aria-disabled')).not.toBe('true');

    entry('Rename').click();
    await until(() => expect(document.activeElement?.matches('input, textarea')).toBe(true));
  });
});

describe.each(KINDS.filter(([{ id }]) => id !== 'sequence-diagram'))(
  'adding from the context menu of $id',
  (editor, sample) => {
    it('names the new element where the menu was opened, as one step of undo', async () => {
      TestBed.configureTestingModule({
        providers: [{ provide: HOST, useValue: new MemoryHost() }, provideEditorKinds(editor)],
      });
      const element = create(Shell);
      const { kind } = await editor.load();
      const opened = await TestBed.inject(DocumentRegistry).open(editor, {
        model: kind.parse(await sample.load()).model,
        name: 'Sample',
      });
      await TestBed.inject(ApplicationRef).whenStable();
      const before = opened.store.model();
      const first = opened.commands.find((c) => c.group === 'edit')!.label;

      await rightClick(() => element.querySelector('f-flow'));
      entry(first).click();
      const field = () => document.activeElement as HTMLTextAreaElement;
      await until(() => expect(field().matches('input, textarea')).toBe(true));
      field().value = 'Typed';
      field().dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );

      expect(JSON.stringify(opened.store.model())).toContain('Typed');
      opened.store.undo();
      expect(opened.store.model()).toBe(before);
    });
  },
);

describe('context menu of a group', () => {
  async function openPackages() {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(classDiagramEditor),
      ],
    });
    const element = create(Shell);
    const { kind } = await classDiagramEditor.load();
    const text =
      'kind: class-diagram\nversion: 1\nname: a\npackages:\n  - { id: p, name: P }\n' +
      'classes:\n  - { id: c, name: C, package: p }\n';
    const opened = await TestBed.inject(DocumentRegistry).open(classDiagramEditor, {
      model: kind.parse(text).model,
      name: 'Sample',
    });
    return { element, opened };
  }

  it('also has the entries that add, which add inside', async () => {
    const { element, opened } = await openPackages();

    await rightClick(() => element.querySelector('.f-group[data-cx-id="p"]'));
    expect(labels()).toContain('Rename');
    entry('Add class').click();

    await until(() => {
      const { classes } = opened.store.model() as { classes: { package?: string }[] };
      expect(classes.map((c) => c.package)).toEqual(['p', 'p']);
    });
  });

  it('adds in the middle of the view when the canvas menu is opened with the keyboard', async () => {
    const { element, opened } = await openPackages();
    await until(() => expect(element.querySelector('.f-node')).not.toBeNull());
    const canvas = opened.injector.get(CanvasControls).canvas()!;
    const run = vi.spyOn(
      opened.commands.find((c) => c.id === 'add-class')!,
      'run' as never,
    ) as unknown as ReturnType<typeof vi.fn>;

    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, cancelable: true }),
    );
    await until(() => expect(labels()).toContain('Add class'));
    entry('Add class').click();

    await until(() => expect(run).toHaveBeenCalled());
    expect(run.mock.calls[0]![0].at).toEqual(canvas.viewMiddle());
  });
});

describe('context menu of a mind map', () => {
  it('offers the clipboard for its branches, and renames', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: new MemoryHost() }, provideEditorKinds(mindMapEditor)],
    });
    const element = create(Shell);
    const { kind } = await mindMapEditor.load();
    const text = 'kind: mindmap\nversion: 1\nname: a\nroot:\n  id: a\n  text: A\n';
    await TestBed.inject(DocumentRegistry).open(mindMapEditor, {
      model: kind.parse(text).model,
      name: 'Sample',
    });

    await rightClick(() => element.querySelector('f-flow'));
    expect(labels()).toEqual(['Select all', 'Fit', 'Copy picture']);

    await rightClick(() => element.querySelector('.f-node'));
    await until(() => expect(labels()).toContain('Rename'));
    expect(labels()).toEqual([
      'Rename',
      'Add linked note',
      'Add frame',
      'Add to frame (needs a frame and an element outside it)',
      'Cut',
      'Copy',
      'Duplicate',
      'Delete',
      'Zoom to selection',
      'Copy picture',
    ]);

    entry('Rename').click();
    await until(() => expect(document.activeElement?.matches('input, textarea')).toBe(true));

    TestBed.inject(ViewMode).toggle();
    await rightClick(() => element.querySelector('.f-node'));
    await until(() => expect(labels()).toEqual(['Copy', 'Zoom to selection', 'Copy picture']));
  });
});

describe('context menu on a pseudostate', () => {
  it('cannot rename what shows no name', async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(stateDiagramEditor),
      ],
    });
    const element = create(Shell);
    const { kind } = await stateDiagramEditor.load();
    await TestBed.inject(DocumentRegistry).open(stateDiagramEditor, {
      model: kind.parse(await STATE_SAMPLES[0]!.load()).model,
      name: 'Sample',
    });

    await rightClick(() => element.querySelector('[data-cx-id="start"]'));

    expect(entry('Rename').getAttribute('aria-disabled')).toBe('true');
  });
});

describe('context menu in the editor of a session', () => {
  it('opens there too, with what the host cannot do disabled', async () => {
    const text = await CLASS_SAMPLES[0]!.load();
    const host = new MemoryHost({ abilities: ['document-session'], document: text });
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: host },
        { provide: CODE_EDITOR_FACTORY, useValue: undefined },
        provideEditorKinds(classDiagramEditor),
      ],
    });
    const element = create(SessionEditor);

    await rightClick(() => element.querySelector('.f-node'));

    expect(labels()).toContain('Rename');
    expect(entry('Copy picture').getAttribute('aria-disabled')).toBe('true');
  });
});
