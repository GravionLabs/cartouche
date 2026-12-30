/** Each kind with free positions adds where the context menu says, in what is there. */
import { TestBed } from '@angular/core/testing';
import type { Rect } from '@gravionlabs/cartouche-format';
import { DocumentRegistry } from '../documents/document-registry';
import { type DiagramEditorKind, provideEditorKinds } from '../documents/editor-kind';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { activityDiagramEditor } from './activity/activity-diagram-editor';
import { c4DiagramEditor } from './c4/c4-diagram-editor';
import { classDiagramEditor } from './class/class-diagram-editor';
import { componentDiagramEditor } from './component/component-diagram-editor';
import { deploymentDiagramEditor } from './deployment/deployment-diagram-editor';
import { dataFlowDiagramEditor } from './dfd/dfd-diagram-editor';
import { erDiagramEditor } from './er/er-diagram-editor';
import { flowchartEditor } from './flowchart/flowchart-editor';
import { stateDiagramEditor } from './state/state-diagram-editor';
import { useCaseDiagramEditor } from './use-case/use-case-diagram-editor';

interface Case {
  readonly editor: DiagramEditorKind;
  readonly command: string;
  readonly text: string;
  /** The holder with two elements far apart, the free point between them, and an outsider. */
  readonly holder?: string;
  /** The field of an element that names its holder. */
  readonly field?: 'parent' | 'package' | 'lane';
  /** The list of the model the new element is the last one of. */
  readonly list: string;
}

/** Two elements in `h`, far apart, and `out` beside them; `extra` says what they are. */
const nested = (kind: string, holder: string, extra: string, field = 'parent') => `kind: ${kind}
version: 1
name: a
elements:
  - { id: h, name: H, ${holder} }
  - { id: a, name: A, ${extra}${field}: h, position: { x: 100, y: 100 } }
  - { id: b, name: B, ${extra}${field}: h, position: { x: 900, y: 600 } }
  - { id: out, name: Out, ${extra}position: { x: 1600, y: 100 } }
`;

const CASES: readonly Case[] = [
  {
    editor: classDiagramEditor,
    command: 'add-class',
    text: `kind: class-diagram
version: 1
name: a
packages:
  - { id: h, name: H }
classes:
  - { id: a, name: A, package: h, position: { x: 100, y: 100 } }
  - { id: b, name: B, package: h, position: { x: 900, y: 600 } }
  - { id: out, name: Out, position: { x: 1600, y: 100 } }
`,
    holder: 'h',
    field: 'package',
    list: 'classes',
  },
  {
    editor: erDiagramEditor,
    command: 'add-entity',
    text: `kind: er-diagram
version: 1
name: a
entities:
  - { id: a, name: A, position: { x: 100, y: 100 } }
  - { id: b, name: B, position: { x: 900, y: 600 } }
  - { id: out, name: Out, position: { x: 1600, y: 100 } }
`,
    list: 'entities',
  },
  {
    editor: stateDiagramEditor,
    command: 'add-state',
    text: `kind: state-diagram
version: 1
name: a
states:
  - { id: h, name: H }
  - { id: a, name: A, parent: h, position: { x: 100, y: 100 } }
  - { id: b, name: B, parent: h, position: { x: 900, y: 600 } }
  - { id: out, name: Out, position: { x: 1600, y: 100 } }
`,
    holder: 'h',
    field: 'parent',
    list: 'states',
  },
  {
    editor: activityDiagramEditor,
    command: 'add-action',
    text: `kind: activity-diagram
version: 1
name: a
lanes:
  - { id: h, name: H }
nodes:
  - { id: a, name: A, lane: h, position: { x: 100, y: 100 } }
  - { id: b, name: B, lane: h, position: { x: 900, y: 600 } }
`,
    holder: 'h',
    field: 'lane',
    list: 'nodes',
  },
  {
    editor: componentDiagramEditor,
    command: 'add-component',
    text: nested('component-diagram', 'type: package', ''),
    holder: 'h',
    field: 'parent',
    list: 'elements',
  },
  {
    editor: deploymentDiagramEditor,
    command: 'add-node',
    text: nested('deployment-diagram', 'type: node', ''),
    holder: 'h',
    field: 'parent',
    list: 'elements',
  },
  {
    editor: useCaseDiagramEditor,
    command: 'add-use-case',
    text: nested('use-case-diagram', 'type: system', 'type: use-case, '),
    holder: 'h',
    field: 'parent',
    list: 'elements',
  },
  {
    editor: c4DiagramEditor,
    command: 'add-container',
    text: nested('c4-diagram', 'type: boundary', 'type: container, '),
    holder: 'h',
    field: 'parent',
    list: 'elements',
  },
  {
    editor: dataFlowDiagramEditor,
    command: 'add-process',
    text: nested('data-flow-diagram', 'type: boundary', ''),
    holder: 'h',
    field: 'parent',
    list: 'elements',
  },
  {
    editor: flowchartEditor,
    command: 'add-process',
    text: `kind: flowchart
version: 1
name: a
nodes:
  - { id: h, type: group, text: H }
  - { id: a, text: A, parent: h, position: { x: 100, y: 100 } }
  - { id: b, text: B, parent: h, position: { x: 900, y: 600 } }
  - { id: out, text: Out, position: { x: 1600, y: 100 } }
`,
    holder: 'h',
    field: 'parent',
    list: 'nodes',
  },
];

type Element = { readonly id: string } & Partial<Record<'parent' | 'package' | 'lane', string>>;

async function open({ editor, text }: Case) {
  TestBed.configureTestingModule({
    providers: [{ provide: HOST, useValue: new MemoryHost() }, provideEditorKinds(editor)],
  });
  const registry = TestBed.inject(DocumentRegistry);
  const { kind } = await editor.load();
  return {
    kind,
    opened: await registry.open(editor, { model: kind.parse(text).model, name: 'a' }),
  };
}

const middle = ({ x, y, width, height }: Rect) => ({ x: x + width / 2, y: y + height / 2 });
const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe.each(CASES)('$command at a place', (the) => {
  async function add(at: { x: number; y: number }, gap?: number) {
    const { kind, opened } = await open(the);
    const rects = (): ReadonlyMap<string, Rect> => kind.layout(opened.store.model()).elements;
    const before = opened.store.model();
    const old = new Map(rects());
    const added: string[] = [];
    opened.commands
      .find(({ id }) => id === the.command)!
      .run({ at, ...(gap ? { gap } : {}), added: (id) => added.push(id) });
    const list = (opened.store.model() as Record<string, Element[]>)[the.list]!;
    const element = list.at(-1)!;
    expect(added).toEqual([element.id]);
    return { opened, before, old, now: rects(), element, rect: rects().get(element.id)! };
  }

  /** Every element but the holder is where it was. */
  function unmoved(old: ReadonlyMap<string, Rect>, now: ReadonlyMap<string, Rect>): void {
    const ids = [...old.keys()].filter((id) => id !== the.holder);
    const places = (rects: ReadonlyMap<string, Rect>) =>
      ids.map((id) => [id, rects.get(id)!.x, rects.get(id)!.y]);
    expect(places(now)).toEqual(places(old));
  }

  it('lies in the holder under the point, its middle there, as one step of undo', async () => {
    const at = { x: 520, y: 360 };
    const { opened, before, old, now, element, rect } = await add(at);

    expect(Math.abs(middle(rect).x - at.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(middle(rect).y - at.y)).toBeLessThanOrEqual(1);
    expect(the.field && element[the.field]).toBe(the.holder);
    unmoved(old, now);

    opened.store.undo();
    expect(opened.store.model()).toBe(before);
  });

  it('lies in no holder away from all, on the grid with a gap', async () => {
    const at = { x: 2503, y: 1207 };
    const { old, now, element, rect } = await add(at, 20);

    // The dots of the grid are in the middle of its cells.
    expect([(rect.x - 10) % 20, (rect.y - 10) % 20]).toEqual([0, 0]);
    expect(Math.abs(middle(rect).x - at.x)).toBeLessThanOrEqual(10);
    expect(Math.abs(middle(rect).y - at.y)).toBeLessThanOrEqual(10);
    expect(the.field && element[the.field]).toBeUndefined();
    unmoved(old, now);
  });

  it('is moved on from where it would cover another one', async () => {
    const taken = (await open(the)).kind;
    TestBed.resetTestingModule();
    const covered = taken.layout(taken.parse(the.text).model).elements.get('a')!;

    // Just right of `a`, where an element with its middle there would reach over it.
    const at = { x: covered.x + covered.width + 5, y: middle(covered).y };

    const { old, now, rect } = await add(at);

    for (const id of ['a', 'b']) expect(overlap(rect, now.get(id)!)).toBe(false);
    unmoved(old, now);
  });
});

describe('a command that adds, without a place', () => {
  it('leaves the element to the layout and reports nothing', async () => {
    const { opened } = await open(CASES[1]!);

    opened.commands.find(({ id }) => id === 'add-entity')!.run();

    const { entities } = opened.store.model() as { entities: { position?: unknown }[] };
    expect(entities).toHaveLength(4);
    expect(entities.at(-1)!.position).toBeUndefined();
  });
});
