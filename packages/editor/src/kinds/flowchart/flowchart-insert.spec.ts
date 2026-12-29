// Inserting a node into a line: the edit, the "+" and the menu entry.
import { ApplicationRef } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { type Flowchart, parseFlowchart } from '@gravionlabs/cartouche-flowchart';
import { Canvas } from '../../canvas/canvas';
import { ViewMode } from '../../canvas/view-mode';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { insertNode } from './flowchart-changes';
import { flowchartEditor } from './flowchart-editor';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const SAMPLE = `kind: flowchart
version: 1
name: Order
nodes:
  - { id: group, type: group, text: Group }
  - { id: check, text: Check, parent: group }
  - { id: ship, text: Ship, parent: group }
  - { id: out, text: Out }
lines:
  - { id: go, from: check, to: ship, text: ok, style: dotted }
  - { id: on, from: ship, to: out }
`;

const at = { x: 100, y: 100 };

describe('insertNode of a flowchart', () => {
  const sample = () => parseFlowchart(SAMPLE);

  it('leads the line to the new node and a new one on, in the group of both ends', () => {
    const { diagram, id } = insertNode(sample(), 'go', { shape: 'decision', at });

    expect(diagram.nodes.at(-1)).toMatchObject({ id, shape: 'decision', parent: 'group' });
    expect(diagram.lines[0]).toEqual({
      id: 'go',
      from: 'check',
      to: id,
      text: 'ok',
      style: 'dotted',
    });
    expect(diagram.lines.at(-1)).toMatchObject({ from: id, to: 'ship' });
    expect(diagram.lines.at(-1)!.text).toBeUndefined();
  });

  it('gives it no group when the ends share none, and offers an end too', () => {
    const { diagram } = insertNode(sample(), 'on', { shape: 'terminator', at });

    expect(diagram.nodes.at(-1)!.parent).toBeUndefined();
    expect(diagram.lines).toHaveLength(3);
  });

  it('changes nothing for a line that is not there', () => {
    const before = sample();

    expect(insertNode(before, 'gone', { shape: 'process', at })).toEqual({ diagram: before });
  });
});

describe('inserting into a line on the canvas of a flowchart', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let opened: OpenDocument;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(flowchartEditor),
      ],
    });
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    // The focus only works in a page.
    document.body.append(element);
    await settle();
    opened = await TestBed.inject(DocumentRegistry).open(flowchartEditor, {
      model: parseFlowchart(SAMPLE),
      name: 'Order',
    });
    await settle();
    await drawn();
    await settle();
  });

  afterEach(() => {
    fixture.destroy();
    element.remove();
  });

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  const until = (check: () => void) => vi.waitFor(check, { timeout: 4000 });
  const drawn = () => until(() => expect(canvas().shown()).toBe(true));
  const canvas = () => fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
  const model = () => opened.store.model() as Flowchart;
  const plus = () => element.querySelector<HTMLButtonElement>('button.cx-line-insert');
  const select = async (...ids: string[]) => {
    opened.injector.get(Selection).set(ids);
    await settle();
  };
  const entries = () => [...document.querySelectorAll<HTMLElement>('.hx-menu-item')];
  const labels = () => entries().map((entry) => entry.textContent!.trim());
  async function choose(label: string): Promise<void> {
    await until(() => expect(labels()).toContain(label));
    entries()
      .find((entry) => entry.textContent!.trim() === label)!
      .click();
    await settle();
  }
  const field = () => element.querySelector<HTMLTextAreaElement>('textarea.rename');

  it('has a "+" on the one selected line, and only there', async () => {
    expect(plus()).toBeNull();

    await select('go');
    await until(() => expect(plus()).not.toBeNull());

    await select('go', 'on');
    await until(() => expect(plus()).toBeNull());
    await select('check');
    expect(plus()).toBeNull();
  });

  it('names the "+" in a tooltip while it has the focus', async () => {
    await select('go');
    await until(() => expect(plus()).not.toBeNull());
    const tooltip = () => document.querySelector('[role="tooltip"]')?.textContent?.trim();

    plus()!.focus();
    await until(() => expect(tooltip()).toBe('Insert into the line'));
    expect(plus()!.getAttribute('aria-label')).toBe('Insert into the line');
  });

  it.each(['view mode', 'a locked document'])('has none in %s', async (mode) => {
    await select('go');
    await until(() => expect(plus()).not.toBeNull());

    if (mode === 'view mode') TestBed.inject(ViewMode).toggle();
    else opened.store.lock();

    await until(() => expect(plus()).toBeNull());
  });

  it('inserts the chosen node from the "+", in renaming and as one step of undo', async () => {
    const before = model();
    await select('go');
    await until(() => expect(plus()).not.toBeNull());

    plus()!.click();
    await choose('Decision');

    const added = model().nodes.at(-1)!;
    expect(model().lines[0]).toMatchObject({ id: 'go', to: added.id });
    expect(opened.injector.get(Selection).ids()).toEqual([added.id]);
    await until(() => expect(document.activeElement).toBe(field() ?? 'field'));
    field()!.value = 'Paid?';
    field()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();
    expect(model().nodes.at(-1)!.text).toBe('Paid?');
    opened.store.undo();
    expect(model()).toBe(before);
    expect(opened.store.canUndo()).toBe(false);
  });

  it('offers the same from "Insert" of the context menu', async () => {
    await select('go');

    element
      .querySelector('f-flow')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true }));
    await choose('Insert');
    await choose('Process');

    expect(model().nodes).toHaveLength(5);
    expect(model().lines).toHaveLength(3);
  });
});
