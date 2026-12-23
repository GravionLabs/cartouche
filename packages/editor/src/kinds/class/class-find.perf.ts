import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { expectWithinBudget, measure } from '@gravionlabs/cartouche-format/testing/perf';
import { parseClassDiagram, type ClassDiagram } from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import { DocumentRegistry } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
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

// Milliseconds; docs/specs/performance-budgets.md.
const BUDGET = { first: 190, further: 50 };

// One key takes about a millisecond or less, far below the smallest budget of 50 ms, which would then
// hide a search many times slower. So a timed run is a batch of keys.
const FIRST_KEYS = 20;
const FURTHER_KEYS = 200;

const WARMUP = 3;
const RUNS = 15;

/** 500 classes with an attribute and a method each, all placed, so that nothing is laid out. */
function model(): ClassDiagram {
  const classes = Array.from({ length: 500 }, (_, i) => ({
    id: `c${i}`,
    name: `Class${i}`,
    position: { x: (i % 25) * 260, y: Math.floor(i / 25) * 200 },
    attributes: [{ visibility: '+', name: `field${i}`, type: 'string' }],
    methods: [{ visibility: '+', name: `run${i}`, params: '', returns: 'void' }],
  }));
  const empty = parseClassDiagram('kind: class-diagram\nversion: 1\nname: Large\n');
  return { ...empty, classes } as ClassDiagram;
}

describe('performance of the search in a class diagram', () => {
  it('takes its keys with 500 classes within its budget', async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(classDiagramEditor),
      ],
    });
    const settle = async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
      await TestBed.inject(ApplicationRef).whenStable();
    };
    const registry = TestBed.inject(DocumentRegistry);
    const fixture = TestBed.createComponent(Shell);
    const element: HTMLElement = fixture.nativeElement;
    document.body.appendChild(element);
    await settle();
    await registry.open(classDiagramEditor, { model: model(), name: 'Large' });
    await settle();
    const canvas = fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
    await vi.waitFor(() => expect(canvas['rendered']()).toBe(true), { timeout: 60_000 });

    const field = () => element.querySelector<HTMLInputElement>('cx-find input')!;
    const count = () => element.querySelector('cx-find [role=status]')!.textContent!.trim();
    const key = (text: string) => {
      field().value = text;
      field().dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const open = () => {
      element.querySelector<HTMLElement>('[data-action=find]')!.click();
      fixture.detectChanges();
    };
    /** Empties the field and closes it: the texts are collected again after the next opening. */
    const close = () => {
      key('');
      element.querySelector<HTMLElement>('cx-find [data-find=close]')!.click();
      fixture.detectChanges();
    };

    // The first keys, each after the search was opened anew. The clock runs only while a key is typed,
    // so that opening and closing are not measured.
    let spent = 0;
    const first = measure(
      () => {
        for (let i = 0; i < FIRST_KEYS; i++) {
          open();
          const from = performance.now();
          key('c');
          spent += performance.now() - from;
          close();
        }
      },
      { warmup: WARMUP, runs: RUNS, now: () => spent },
    );

    // Further keys, with the texts collected: in turn one that leaves 111 hits and one that leaves 11.
    open();
    key('c');
    expect(count()).toBe('500 hits');
    const further = measure(
      () => {
        for (let i = 0; i < FURTHER_KEYS; i++) key(i % 2 ? 'class49' : 'class4');
      },
      { warmup: WARMUP, runs: RUNS },
    );
    key('class499');
    expect(count()).toBe('1 hit');

    element.remove();
    expectWithinBudget(`search class-diagram 500, ${FIRST_KEYS} first keys`, first, BUDGET.first);
    expectWithinBudget(
      `search class-diagram 500, ${FURTHER_KEYS} further keys`,
      further,
      BUDGET.further,
    );
  }, 120_000);
});
