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
const BUDGET = { first: 160, further: 80 };

// One key takes about a millisecond or less, far below the smallest budget of 50 ms, which would then
// hide a search many times slower. So a timed run is a batch of keys.
const FIRST_KEYS = 40;
const FURTHER_KEYS = 200;

// A first key needs a new model, and drawing 500 classes anew takes about 100 ms outside the clock, so
// the first keys have fewer runs.
const FIRST_RUNS = { warmup: 2, runs: 9 };
const FURTHER_RUNS = { warmup: 3, runs: 15 };

/**
 * 500 classes with a stereotype, a note, an attribute and a method each, all placed, so that nothing is
 * laid out.
 */
function model(): ClassDiagram {
  const classes = Array.from({ length: 500 }, (_, i) => ({
    id: `c${i}`,
    name: `Class${i}`,
    stereotype: 'entity',
    notes: [`note ${i}`],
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
    const { store } = await registry.open(classDiagramEditor, { model: model(), name: 'Large' });
    await settle();
    const canvas = fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
    await vi.waitFor(() => expect(canvas['rendered']()).toBe(true), { timeout: 60_000 });

    element.querySelector<HTMLElement>('[data-action=find]')!.click();
    fixture.detectChanges();
    // Looked up once: a search for it in the page with 500 classes takes longer than a key.
    const field = element.querySelector<HTMLInputElement>('cx-find input')!;
    const count = () => element.querySelector('cx-find [role=status]')!.textContent!.trim();
    const key = (text: string) => {
      field.value = text;
      field.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    /** A new model with the same content: the next key collects the texts of the diagram again. */
    const change = () => {
      store.apply((current) => ({ ...(current as ClassDiagram) }));
      TestBed.tick();
    };

    // The first keys, each with a model that was not searched yet. The clock runs only while the key is
    // typed, so that emptying the field and changing the model are not measured.
    let spent = 0;
    const first = measure(
      () => {
        for (let i = 0; i < FIRST_KEYS; i++) {
          key('');
          change();
          const from = performance.now();
          key('c');
          spent += performance.now() - from;
        }
      },
      { ...FIRST_RUNS, now: () => spent },
    );

    // Further keys, with the texts collected: in turn one that leaves 111 hits and one that leaves 11.
    expect(count()).toBe('500 hits');
    const further = measure(() => {
      for (let i = 0; i < FURTHER_KEYS; i++) key(i % 2 ? 'class49' : 'class4');
    }, FURTHER_RUNS);
    key('class499');
    expect(count()).toBe('1 hit');

    element.remove();
    expectWithinBudget(`search class-diagram 500, ${FIRST_KEYS} first keys`, first, BUDGET.first);
    expectWithinBudget(
      `search class-diagram 500, ${FURTHER_KEYS} further keys`,
      further,
      BUDGET.further,
    );
  }, 300_000);
});
