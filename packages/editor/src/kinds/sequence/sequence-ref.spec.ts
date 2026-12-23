// The reference to another interaction (`ref`) in the editor: added from the toolbar, edited in the
// inspector, and a step of the walkthrough.

import { ApplicationRef } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { parseSequenceDiagram, type SequenceDiagram } from '@gravionlabs/cartouche-uml';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { TestingProgram } from '../../shell/testing-program';
import { axeFindings } from '../../testing/axe';
import { sequenceEditor } from './index';
import { SAMPLE } from './testing';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

describe('a reference in the sequence editor', () => {
  let fixture: ComponentFixture<TestingProgram>;
  let element: HTMLElement;
  let open: OpenDocument;

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    await TestBed.inject(ApplicationRef).whenStable();
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [{ provide: HOST, useValue: new MemoryHost() }] });
    open = await TestBed.inject(DocumentRegistry).open(sequenceEditor, {
      model: parseSequenceDiagram(SAMPLE),
      name: 'Sample',
    });
    fixture = TestBed.createComponent(TestingProgram);
    element = fixture.nativeElement;
    document.body.append(element);
    await settle();
  });
  afterEach(() => element.remove());

  const model = () => open.store.model() as SequenceDiagram;
  const added = () => model().messages.at(-1);
  const button = () => element.querySelector<HTMLButtonElement>('[data-action="add-ref"]')!;
  const inspector = () => element.querySelector<HTMLElement>('cx-inspector-frame')!;
  const node = () => element.querySelector<HTMLElement>('.cx-seq-reference')!;
  const fields = (name: string) => [
    ...inspector().querySelectorAll<HTMLInputElement>(`[name="${name}"]`),
  ];
  const select = async (...ids: string[]) => {
    open.injector.get(Selection).set(ids);
    await settle();
  };
  const change = async (name: string, value: string) => {
    const field = fields(name)[0]!;
    field.value = value;
    field.dispatchEvent(new Event('change'));
    await settle();
  };
  const toggle = async (index: number) => {
    fields('over')[index]!.click();
    await settle();
  };
  /** A reference over Alice and Bob, added from the toolbar. */
  const add = async () => {
    await select('b', 'a');
    button().click();
    await settle();
  };

  it('is added from the toolbar for the selected participants, and selected', async () => {
    expect(button().getAttribute('aria-disabled')).toBe('true');
    await select('first');
    expect(button().getAttribute('aria-disabled')).toBe('true');

    await add();

    expect(added()).toEqual({ id: 'ref-1', ref: 'Interaction', over: ['a', 'b'] });
    expect(open.injector.get(Selection).ids()).toEqual(['ref-1']);
    expect(node().getAttribute('aria-label')).toBe('Reference: Interaction, over Alice, Bob');
    expect(node().querySelector('.operator')!.textContent).toBe('ref');
    expect(node().querySelector('.reference-text')!.textContent).toBe('Interaction');
    expect(await axeFindings(element)).toEqual([]);

    open.store.undo();
    expect(model().messages).toHaveLength(4);
  });

  it('has its text, participants and file in the inspector', async () => {
    await add();
    expect(inspector().querySelector('.heading .kind')!.textContent!.trim()).toBe('Reference');

    await change('ref', ' Sign in ');
    await change('file', ' sign-in.uml.yaml ');
    await toggle(2);
    await toggle(0);

    expect(added()).toEqual({
      id: 'ref-1',
      ref: 'Sign in',
      over: ['b', 'c'],
      file: 'sign-in.uml.yaml',
    });

    // What it needs stays.
    await change('ref', '  ');
    expect(fields('ref')[0]!.value).toBe('Sign in');
    await toggle(1);
    await toggle(2);
    expect(fields('over')[2]!.checked).toBe(true);
    expect(added()).toMatchObject({ ref: 'Sign in', over: ['c'] });

    await change('file', '');
    expect(added()).not.toHaveProperty('file');
  });

  it('is edited in place with F2 and deleted like a message', async () => {
    await add();
    element
      .querySelector('f-flow')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
    await settle();
    const field = node().querySelector<HTMLTextAreaElement>('textarea')!;
    field.value = 'Payment';
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();
    expect(added()).toMatchObject({ ref: 'Payment' });

    element.querySelector<HTMLElement>('[data-action="delete"]')!.click();
    await settle();
    expect(model().messages).toHaveLength(4);
    expect(node()).toBeNull();
  });

  it('is one step of the walkthrough', async () => {
    await add();
    element.querySelector<HTMLElement>('[data-action="walkthrough"]')!.click();
    await settle();
    element.querySelector<HTMLElement>('[data-walk="end"]')!.click();
    await settle();
    // The walk stops before the choice of the `alt`.
    element.querySelector<HTMLElement>('[data-branch]')!.click();
    await settle();
    element.querySelector<HTMLElement>('[data-walk="end"]')!.click();
    await settle();

    const said = element
      .querySelector('cx-walkthrough-panel [role="status"]')!
      .textContent!.replace(/\s+/g, ' ');
    expect(said).toContain('Reference 5 of 5');
    expect(said).toContain('Interaction');
    expect(said).toContain('reference over Alice, Bob');
    expect(node().classList).toContain('cx-walk-current');
  });
});
