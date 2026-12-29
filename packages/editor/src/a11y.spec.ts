/**
 * The automatic accessibility checks, after Ariadne's `a11y.spec.ts` at commit 58d8016: axe on every
 * view of the editor, and the size of the targets. What only a person can check is in
 * `docs/specs/accessibility-checklist.md`.
 *
 * axe runs on every view under the light theme, and under the dark and the high contrast theme on the
 * views whose elements or attributes differ by theme (`themed`): it runs here without colors, which
 * `theme/theme-contrast.spec.ts` checks. The whole set (`scripts/verify.sh --whole`, before a
 * release) runs every view under every theme.
 */
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { DocumentRegistry, type OpenDocument } from './documents/document-registry';
import { provideEditorKinds } from './documents/editor-kind';
import { Selection } from './documents/view-state';
import type { Draft } from './host/host';
import { HOST } from './host/host-token';
import { MemoryHost } from './host/memory-host';
import { activityDiagramEditor } from './kinds/activity/activity-diagram-editor';
import { c4DiagramEditor } from './kinds/c4/c4-diagram-editor';
import { classDiagramEditor } from './kinds/class/class-diagram-editor';
import { componentDiagramEditor } from './kinds/component/component-diagram-editor';
import { deploymentDiagramEditor } from './kinds/deployment/deployment-diagram-editor';
import { erDiagramEditor } from './kinds/er/er-diagram-editor';
import { mindMapEditor } from './kinds/mindmap/mindmap-editor';
import { sequenceEditor } from './kinds/sequence';
import { SAMPLE as SEQUENCE_BASE } from './kinds/sequence/testing';
import { flowchartEditor } from './kinds/flowchart/flowchart-editor';
import { stateDiagramEditor } from './kinds/state/state-diagram-editor';
import { useCaseDiagramEditor } from './kinds/use-case/use-case-diagram-editor';
import { AppErrors } from './shell/app-errors';
import { DocumentFiles } from './shell/document-files';
import { DocumentMessages } from './shell/document-messages';
import { ErrorBanner } from './shell/error-banner';
import { FileActions } from './shell/file-actions';
import { NARROW_QUERY } from './shell/new-dialog';
import { TestingProgram } from './shell/testing-program';
import { CODE_EDITOR_FACTORY } from './source/code-editor';
import { axeFindings, smallTargets } from './testing/axe';
import themeCss from './theme/theme.css' with { loader: 'text' };
import { Theme, type ThemeName } from './theme/theme';
import { provideMemoryStorage } from './testing/memory-storage';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const parse = async (text: string) => (await classDiagramEditor.load()).kind.parse(text).model;

const THEMES: readonly ThemeName[] = ['light', 'dark', 'high-contrast'];
/** Set by `scripts/verify.sh --whole`. Read from `globalThis`: the specs are built without Node's types. */
const WHOLE =
  (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env[
    'CARTOUCHE_WHOLE_SET'
  ] === '1';

const SAMPLE = `kind: class-diagram
version: 1
name: Orders
packages:
  - id: domain
    name: Domain
classes:
  - id: order
    name: Order
    package: domain
    attributes:
      - { visibility: "-", name: total, type: Money }
    methods:
      - { visibility: "+", name: add, params: "line: Line", returns: void }
  - id: line
    name: Line
relations:
  - id: has
    kind: composition
    from: order
    to: line
`;

const ER_SAMPLE = `kind: er-diagram
version: 1
name: Shop
entities:
  - id: customer
    name: Customer
    attributes:
      - { name: id, type: uuid, key: true }
  - id: order
    name: Order
relationships:
  - id: places
    from: customer
    to: order
    label: places
    cardinality: { from: one, to: zero-or-many }
`;

const MIND_MAP_SAMPLE = `kind: mindmap
version: 1
name: Release
root:
  id: release
  text: Release
  children:
    - id: docs
      text: Docs
    - id: tests
      text: Tests
`;

const FLOWCHART_SAMPLE = `kind: flowchart
version: 1
name: Order
nodes:
  - id: stock
    shape: decision
    text: In stock?
  - id: store
    shape: database
    text: Orders
    color: blue
  - id: ship
    type: group
    text: Shipping
  - id: pack
    text: Pack
    parent: ship
lines:
  - id: yes
    from: stock
    to: pack
    text: yes
  - id: save
    from: stock
    to: store
    style: dotted
`;

const STATE_SAMPLE = `kind: state-diagram
version: 1
name: Order
states:
  - id: start
    type: initial
  - id: open
    name: Open
  - id: draft
    name: Draft
    parent: open
    entry: reset
  - id: done
    type: final
transitions:
  - id: begin
    from: start
    to: open
  - id: close
    from: open
    to: done
    trigger: close
`;

const ACTIVITY_SAMPLE = `kind: activity-diagram
version: 1
name: Order
nodes:
  - id: start
    type: initial
  - id: check
    name: Check
  - id: paid
    type: decision
    name: Paid?
  - id: split
    type: fork
  - id: done
    type: final
flows:
  - id: begin
    from: start
    to: check
  - id: yes
    from: paid
    to: done
    guard: paid
`;

const COMPONENT_SAMPLE = `kind: component-diagram
version: 1
name: Shop
elements:
  - id: shop
    type: package
    name: Shop
  - id: orders
    name: Orders
    stereotype: service
    parent: shop
  - id: cart
    name: Cart
    parent: orders
  - id: web
    name: Web
  - id: api
    type: interface
    name: Orders API
relations:
  - id: provides
    kind: provides
    from: orders
    to: api
  - id: requires
    kind: requires
    from: web
    to: api
`;

const DEPLOYMENT_SAMPLE = `kind: deployment-diagram
version: 1
name: Shop
elements:
  - id: cluster
    name: Cluster
    stereotype: execution environment
  - id: orders
    type: artifact
    name: orders.jar
    parent: cluster
  - id: config
    type: artifact
    name: orders.yaml
  - id: database
    name: Database
relations:
  - id: stores
    kind: communication-path
    from: cluster
    to: database
    label: TCP
  - id: reads
    kind: depends-on
    from: orders
    to: config
`;

const USE_CASE_SAMPLE = `kind: use-case-diagram
version: 1
name: Shop
elements:
  - id: customer
    type: actor
    name: Customer
  - id: shop
    type: system
    name: Shop
  - id: order
    name: Order goods
    parent: shop
  - id: pay
    name: Pay
    parent: shop
relations:
  - id: orders
    kind: association
    from: customer
    to: order
  - id: includes
    kind: include
    from: order
    to: pay
`;

const C4_SAMPLE = `kind: c4-diagram
version: 1
name: Shop
elements:
  - id: customer
    type: person
    name: Customer
    external: true
  - id: platform
    type: boundary
    name: Platform
  - id: web
    type: container
    name: Web
    technology: Angular
    parent: platform
  - id: db
    type: container
    name: Orders
    shape: database
    parent: platform
relations:
  - id: uses
    from: customer
    to: web
    text: orders
`;

// The sample of the sequence tests, with what it lacks: a reference and a note.
const SEQUENCE_SAMPLE = `${SEQUENCE_BASE}  - id: again
    ref: Sign in
    over: [a, b]
notes:
  - on: c
    text: a store
`;

async function openEditor(drafts: readonly Draft[] = []) {
  const host = new MemoryHost();
  // Drafts are looked for once, when the editor starts.
  for (const draft of drafts) await host.drafts!.write(draft);
  TestBed.configureTestingModule({
    providers: [
      provideMemoryStorage(),
      { provide: HOST, useValue: host },
      {
        provide: CODE_EDITOR_FACTORY,
        useValue: async () => ({
          setText: () => {},
          showError: () => {},
          mark: () => {},
          scrollTo: () => {},
          reveal: () => {},
          destroy: () => {},
        }),
      },
      provideEditorKinds(
        classDiagramEditor,
        erDiagramEditor,
        mindMapEditor,
        flowchartEditor,
        stateDiagramEditor,
        activityDiagramEditor,
        componentDiagramEditor,
        deploymentDiagramEditor,
        useCaseDiagramEditor,
        c4DiagramEditor,
        sequenceEditor,
      ),
    ],
  });
  const fixture = TestBed.createComponent(TestingProgram);
  const element: HTMLElement = fixture.nativeElement;
  // In the page, as a program has it: axe checks the whole body.
  document.body.append(element);
  const registry = TestBed.inject(DocumentRegistry);
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  await settle();
  const click = async (selector: string) => {
    element.querySelector<HTMLElement>(selector)!.click();
    await settle();
  };
  const open = async (model?: Awaited<ReturnType<typeof parse>>): Promise<OpenDocument> => {
    const opened = await registry.open(classDiagramEditor, {
      model: model ?? (await parse(SAMPLE)),
      name: 'Orders',
    });
    await settle();
    return opened;
  };
  const select = async (...ids: string[]) => {
    registry.active()!.injector.get(Selection).set(ids);
    await settle();
  };
  const openEr = async (text = ER_SAMPLE): Promise<OpenDocument> => {
    const { kind } = await erDiagramEditor.load();
    const opened = await registry.open(erDiagramEditor, {
      model: kind.parse(text).model,
      name: 'Shop',
    });
    await settle();
    return opened;
  };
  const openMindMap = async (): Promise<OpenDocument> => {
    const { kind } = await mindMapEditor.load();
    const opened = await registry.open(mindMapEditor, {
      model: kind.parse(MIND_MAP_SAMPLE).model,
      name: 'Release',
    });
    await settle();
    return opened;
  };
  const openFlowchart = async (text = FLOWCHART_SAMPLE): Promise<OpenDocument> => {
    const { kind } = await flowchartEditor.load();
    const opened = await registry.open(flowchartEditor, {
      model: kind.parse(text).model,
      name: 'Order',
    });
    await settle();
    return opened;
  };
  const openState = async (text = STATE_SAMPLE): Promise<OpenDocument> => {
    const { kind } = await stateDiagramEditor.load();
    const opened = await registry.open(stateDiagramEditor, {
      model: kind.parse(text).model,
      name: 'Order',
    });
    await settle();
    return opened;
  };
  const openActivity = async (text = ACTIVITY_SAMPLE): Promise<OpenDocument> => {
    const { kind } = await activityDiagramEditor.load();
    const opened = await registry.open(activityDiagramEditor, {
      model: kind.parse(text).model,
      name: 'Order',
    });
    await settle();
    return opened;
  };
  const openComponent = async (text = COMPONENT_SAMPLE): Promise<OpenDocument> => {
    const { kind } = await componentDiagramEditor.load();
    const opened = await registry.open(componentDiagramEditor, {
      model: kind.parse(text).model,
      name: 'Shop',
    });
    await settle();
    return opened;
  };
  const openDeployment = async (text = DEPLOYMENT_SAMPLE): Promise<OpenDocument> => {
    const { kind } = await deploymentDiagramEditor.load();
    const opened = await registry.open(deploymentDiagramEditor, {
      model: kind.parse(text).model,
      name: 'Shop',
    });
    await settle();
    return opened;
  };
  const openUseCase = async (text = USE_CASE_SAMPLE): Promise<OpenDocument> => {
    const { kind } = await useCaseDiagramEditor.load();
    const opened = await registry.open(useCaseDiagramEditor, {
      model: kind.parse(text).model,
      name: 'Shop',
    });
    await settle();
    return opened;
  };
  const openC4 = async (text = C4_SAMPLE): Promise<OpenDocument> => {
    const { kind } = await c4DiagramEditor.load();
    const opened = await registry.open(c4DiagramEditor, {
      model: kind.parse(text).model,
      name: 'Shop',
    });
    await settle();
    return opened;
  };
  const openSequence = async (text = SEQUENCE_SAMPLE): Promise<OpenDocument> => {
    const { kind } = await sequenceEditor.load();
    const opened = await registry.open(sequenceEditor, {
      model: kind.parse(text).model,
      name: 'Sample',
    });
    await settle();
    return opened;
  };
  return {
    fixture,
    element,
    settle,
    click,
    open,
    openEr,
    openMindMap,
    openFlowchart,
    openState,
    openActivity,
    openComponent,
    openDeployment,
    openUseCase,
    openC4,
    openSequence,
    select,
  };
}

type Editor = Awaited<ReturnType<typeof openEditor>>;

/** A view: what shows it, and what must be on the page then. */
interface View {
  readonly name: string;
  readonly shown: string;
  /** Its elements or attributes differ by theme, so axe runs on it under each of them. */
  readonly themed?: true;
  /** What an earlier session left behind. */
  readonly drafts?: readonly Draft[];
  readonly show: (editor: Editor) => Promise<unknown>;
}

const sample = async (e: Editor) => {
  await e.open();
};

const selected = (...ids: string[]) => {
  return async (e: Editor) => {
    await e.open();
    await e.select(...ids);
  };
};

const contextMenu = (target: string) => async (e: Editor) => {
  await e.open();
  await vi.waitFor(async () => {
    e.element
      .querySelector(target)!
      .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await e.settle();
    expect(document.querySelector('.hx-menu-item')).not.toBeNull();
  });
};

const sequenceSelected = (...ids: string[]) => {
  return async (e: Editor) => {
    await e.openSequence();
    await e.select(...ids);
  };
};

/** The walkthrough of the sample, after the clicks on these buttons of its panel. */
const walkthrough = (...buttons: string[]) => {
  return async (e: Editor) => {
    await e.openSequence();
    await e.click('[data-action=walkthrough]');
    for (const button of buttons) await e.click(`cx-walkthrough-panel ${button}`);
  };
};

const VIEWS: readonly View[] = [
  {
    name: 'the context menu of an element',
    shown: '.hx-menu-overlay .hx-menu-item',
    show: contextMenu('[data-cx-id="line"]'),
  },
  {
    name: 'the context menu of the canvas',
    shown: '.hx-menu-overlay .hx-menu-item',
    show: contextMenu('cx-class-canvas f-flow'),
  },
  { name: 'the shell without a document', shown: '.empty cx-file-actions', show: async () => {} },
  {
    name: 'the new diagram dialog',
    shown: 'cx-new-dialog dialog[open]',
    // The pictures of the samples are drawn in the colors of the theme.
    themed: true,
    show: (e) => e.click('[data-file=new]'),
  },
  {
    name: 'the new diagram dialog in a narrow window',
    shown: 'cx-new-dialog select',
    themed: true,
    show: async (e) => {
      const matchMedia = globalThis.matchMedia;
      vi.stubGlobal('matchMedia', (query: string) =>
        query === NARROW_QUERY
          ? { matches: true, addEventListener: () => {}, removeEventListener: () => {} }
          : matchMedia?.(query),
      );
      await e.click('[data-file=new]');
    },
  },
  {
    name: 'the tabs of several documents, one of them unsaved',
    shown: '.hx-tab-bar-tab-modified',
    show: async (e) => {
      await e.open();
      const second = await e.open();
      second.store.apply((model) => ({ ...(model as object), name: 'Changed' }));
      await e.settle();
    },
  },
  { name: 'a class diagram', shown: '.class-card', show: sample },
  {
    name: 'the reopened drafts of an earlier session, one of them unreadable',
    shown: 'cx-draft-banner [data-draft=delete]',
    drafts: [SAMPLE, SAMPLE, 'nonsense'].map((content, at) => ({
      id: `draft-${at}`,
      name: `Orders ${at}`,
      content,
      savedAt: '2026-12-22T12:00:00.000Z',
    })),
    show: async (e) => {
      // Reading a draft loads every registered kind, which may take longer than `settle`.
      await vi.waitFor(
        () => {
          expect(e.element.querySelector('cx-draft-banner [data-draft=delete]')).not.toBeNull();
        },
        { timeout: 4000 },
      );
      await e.settle();
    },
  },
  {
    name: 'the message about a file that could not be opened',
    shown: '.messages [data-retry]',
    show: async (e) => {
      TestBed.inject(DocumentFiles).report('"a.uml.yaml" could not be opened.', () => {});
      await e.settle();
    },
  },
  {
    name: 'the details of the diagram, with the description unfolded',
    shown: 'cx-diagram-details textarea',
    show: async (e) => {
      await e.open();
      await e.click('cx-diagram-details .toggle');
    },
  },
  {
    name: 'an empty class diagram',
    shown: '.empty-diagram button',
    show: async (e) => e.open(await parse('kind: class-diagram\nversion: 1\nname: Empty\n')),
  },
  {
    name: 'the inspector of a class',
    shown: 'cx-inspector-frame [name=stereotype]',
    show: selected('order'),
  },
  {
    name: 'the inspector with a member that cannot be read',
    shown: 'cx-inspector-frame [role=alert]',
    show: async (e) => {
      await selected('order')(e);
      const field = e.element.querySelector<HTMLInputElement>('[name=member]')!;
      field.value = '(';
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      await e.settle();
    },
  },
  {
    name: 'the inspector of a relation',
    shown: 'cx-inspector-frame [name=multiplicity-to]',
    show: selected('has'),
  },
  {
    name: 'the inspector of a package',
    shown: 'cx-inspector-frame [name=layer]',
    show: selected('domain'),
  },
  {
    name: 'the inspector of several elements',
    shown: 'cx-inspector-frame footer',
    show: selected('order', 'line'),
  },
  {
    name: 'a name being typed on the canvas',
    shown: 'cx-class-canvas .rename',
    show: async (e) => {
      await selected('order')(e);
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
      await e.settle();
    },
  },
  {
    name: 'a member that cannot be read, typed on the canvas',
    shown: 'cx-class-canvas .line-error',
    show: async (e) => {
      await e.open();
      e.element
        .querySelector('.attributes li')!
        .dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      await e.settle();
      const field = e.element.querySelector<HTMLTextAreaElement>('textarea.rename')!;
      field.value = 'no member';
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await e.settle();
    },
  },
  {
    name: 'a selected entity with its attributes and the bar below it',
    shown: 'cx-er-canvas .attribute-bar',
    show: async (e) => {
      await e.openEr();
      await e.select('customer');
    },
  },
  {
    name: 'an attribute that cannot be read, typed on the card',
    shown: 'cx-er-canvas .line-error',
    show: async (e) => {
      await e.openEr();
      await e.select('customer');
      e.element.querySelector<HTMLButtonElement>('cx-er-canvas .attribute-bar button')!.click();
      await e.settle();
      const field = e.element.querySelector<HTMLInputElement>('cx-er-canvas input.line')!;
      field.value = 'a: b c';
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await e.settle();
    },
  },
  {
    name: 'the bar of a selected class, with its menu',
    shown: 'cx-member-bar [role=menu]',
    show: async (e) => {
      await selected('order')(e);
      await e.click('cx-member-bar .more');
    },
  },
  {
    name: 'a new member being typed',
    shown: 'cx-class-canvas textarea.add',
    show: async (e) => {
      await selected('order')(e);
      await e.click('cx-member-bar [data-add=attributes]');
    },
  },
  {
    name: 'the choice of the kind of a relation',
    shown: 'cx-relation-choice dialog[open]',
    show: async (e) => {
      await e.open();
      e.fixture.debugElement
        .query(By.css('cx-canvas'))
        .triggerEventHandler('connectRequested', { sourceId: 'line', targetId: 'order' });
      await e.settle();
    },
  },
  { name: 'an entity-relationship diagram', shown: '.entity-card', show: (e) => e.openEr() },
  { name: 'a mind map', shown: '.topic-card', show: (e) => e.openMindMap() },
  {
    name: 'a selected node of a mind map with the bar below it',
    shown: 'cx-mindmap-canvas .topic-bar',
    show: async (e) => {
      await e.openMindMap();
      await e.select('docs');
    },
  },
  {
    name: 'the name of a node of a mind map that is being typed',
    shown: 'cx-mindmap-canvas textarea',
    show: async (e) => {
      await e.openMindMap();
      await e.select('docs');
      e.element.querySelector<HTMLButtonElement>('.topic-bar [data-add="child"]')!.click();
      await vi.waitFor(() =>
        expect(document.querySelector('cx-mindmap-canvas textarea')).not.toBeNull(),
      );
    },
  },
  {
    name: 'a node of a mind map added by key and reached by the arrows',
    shown: 'cx-mindmap-canvas f-flow[aria-activedescendant]',
    show: async (e) => {
      await e.openMindMap();
      await e.select('docs');
      const flow = e.element.querySelector('cx-mindmap-canvas f-flow')!;
      flow.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }),
      );
      await vi.waitFor(() => expect(flow.getAttribute('aria-activedescendant')).not.toBeNull());
    },
  },
  {
    name: 'a mind map with a folded branch',
    shown: 'cx-mindmap-canvas .fold.closed',
    show: async (e) => {
      await e.openMindMap();
      e.element.querySelector<HTMLButtonElement>('.f-node[data-cx-id="release"] .fold')!.click();
      await e.settle();
    },
  },
  {
    name: 'the inspector of a node of a mind map',
    shown: 'cx-mindmap-inspector [name=text]',
    show: async (e) => {
      await e.openMindMap();
      await e.select('docs');
    },
  },
  {
    name: 'the inspector of a mind map',
    shown: 'cx-mindmap-inspector [name=description]',
    show: (e) => e.openMindMap(),
  },
  {
    name: 'the name of an entity added by key',
    shown: 'cx-er-canvas .rename',
    show: async (e) => {
      await e.openEr();
      await e.select('customer');
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true }));
      await vi.waitFor(() => expect(document.querySelector('cx-er-canvas .rename')).not.toBeNull());
      await e.settle();
    },
  },
  {
    name: 'the keyboard shortcuts of an entity-relationship diagram',
    shown: 'cx-shortcuts-dialog dialog[open]',
    show: async (e) => {
      await e.openEr();
      await e.click('[data-action=shortcuts]');
    },
  },
  {
    name: 'an empty entity-relationship diagram',
    shown: 'cx-er-canvas .empty-diagram button',
    show: (e) => e.openEr('kind: er-diagram\nversion: 1\nname: Empty\n'),
  },
  {
    name: 'the inspector of an entity',
    shown: 'cx-er-inspector [name=new-attribute]',
    show: async (e) => {
      await e.openEr();
      await e.select('customer');
    },
  },
  {
    name: 'the inspector with a new attribute that cannot be read',
    shown: 'cx-er-inspector [role=alert]',
    show: async (e) => {
      await e.openEr();
      await e.select('customer');
      const field = e.element.querySelector<HTMLInputElement>('[name=new-attribute]')!;
      field.value = 'id:';
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      await e.settle();
    },
  },
  {
    name: 'the inspector of a relationship',
    shown: 'cx-er-inspector [name=cardinality-to]',
    show: async (e) => {
      await e.openEr();
      await e.select('places');
    },
  },
  {
    name: 'the choice of the cardinalities of a relationship',
    shown: 'cx-cardinality-choice dialog[open]',
    show: async (e) => {
      await e.openEr();
      e.fixture.debugElement
        .query(By.css('cx-canvas'))
        .triggerEventHandler('connectRequested', { sourceId: 'customer', targetId: 'order' });
      await e.settle();
    },
  },
  {
    name: 'the name of a state added with N',
    shown: 'cx-state-canvas .rename',
    show: async (e) => {
      await e.openState();
      await e.select('done');
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', cancelable: true }));
      await vi.waitFor(() =>
        expect(document.querySelector('cx-state-canvas .rename')).not.toBeNull(),
      );
    },
  },
  { name: 'a flowchart', shown: '.flow-node', show: (e) => e.openFlowchart() },
  {
    name: 'an empty flowchart',
    shown: 'cx-flowchart-canvas .empty-diagram button',
    show: (e) => e.openFlowchart('kind: flowchart\nversion: 1\nname: Empty\n'),
  },
  {
    name: 'the text of a node of a flowchart being typed',
    shown: 'cx-flowchart-canvas .rename',
    show: async (e) => {
      await e.openFlowchart();
      await e.select('stock');
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
      await vi.waitFor(() =>
        expect(document.querySelector('cx-flowchart-canvas .rename')).not.toBeNull(),
      );
      await e.settle();
    },
  },
  { name: 'a state diagram', shown: '.state-card', show: (e) => e.openState() },
  {
    name: 'an empty state diagram',
    shown: 'cx-state-canvas .empty-diagram button',
    show: (e) => e.openState('kind: state-diagram\nversion: 1\nname: Empty\n'),
  },
  {
    name: 'the inspector of a state',
    shown: 'cx-state-inspector [name=name]',
    show: async (e) => {
      await e.openState();
      await e.select('open');
    },
  },
  {
    name: 'the inspector of several states, to put them into another',
    shown: 'cx-state-inspector [name=parent]',
    show: async (e) => {
      await e.openState();
      await e.select('draft', 'done');
    },
  },
  {
    name: 'the inspector of a transition',
    shown: 'cx-state-inspector [name=line]',
    show: async (e) => {
      await e.openState();
      await e.select('close');
    },
  },
  {
    name: 'the inspector with a line of a transition that cannot be read',
    shown: 'cx-state-inspector [role=alert]',
    show: async (e) => {
      await e.openState();
      await e.select('close');
      const field = e.element.querySelector<HTMLInputElement>('[name=line]')!;
      field.value = 'close [';
      field.dispatchEvent(new Event('change'));
      await e.settle();
    },
  },
  {
    name: 'the name of a state being typed',
    shown: 'cx-state-canvas .rename',
    show: async (e) => {
      await e.openState();
      await e.select('draft');
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
      await vi.waitFor(() =>
        expect(document.querySelector('cx-state-canvas .rename')).not.toBeNull(),
      );
      await e.settle();
    },
  },
  { name: 'an activity diagram', shown: '.activity-action', show: (e) => e.openActivity() },
  {
    name: 'an activity diagram with lanes and the list of them',
    shown: 'cx-activity-inspector [name=lane-name]',
    show: (e) =>
      e.openActivity(
        'kind: activity-diagram\nversion: 1\nname: Order\nlanes:\n  - id: sales\n    name: Sales\n' +
          'nodes:\n  - id: check\n    name: Check\n    lane: sales\nflows: []\n',
      ),
  },
  {
    name: 'the inspector of the lane of a node of an activity diagram',
    shown: 'cx-activity-inspector [name=lane]',
    show: async (e) => {
      await e.openActivity(
        'kind: activity-diagram\nversion: 1\nname: Order\nlanes:\n  - id: sales\n    name: Sales\n' +
          'nodes:\n  - id: check\n    name: Check\n    lane: gone\nflows: []\n',
      );
      await e.select('check');
    },
  },
  {
    name: 'an empty activity diagram',
    shown: 'cx-activity-canvas .empty-diagram button',
    show: (e) => e.openActivity('kind: activity-diagram\nversion: 1\nname: Empty\n'),
  },
  {
    name: 'the inspector of a node of an activity diagram',
    shown: 'cx-activity-inspector cx-inspector-frame',
    show: async (e) => {
      await e.openActivity();
      await e.select('check');
    },
  },
  {
    name: 'the name of an action added with N',
    shown: 'cx-activity-canvas .rename',
    show: async (e) => {
      await e.openActivity();
      await e.select('done');
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', cancelable: true }));
      await vi.waitFor(() =>
        expect(document.querySelector('cx-activity-canvas .rename')).not.toBeNull(),
      );
    },
  },
  {
    name: 'the inspector of a decision',
    shown: 'cx-activity-inspector [name=guard-yes]',
    show: async (e) => {
      await e.openActivity();
      await e.select('paid');
    },
  },
  {
    name: 'the inspector of a flow of an activity diagram',
    shown: 'cx-activity-inspector [name=to]',
    show: async (e) => {
      await e.openActivity();
      await e.select('yes');
    },
  },
  {
    name: 'the question for the name of a new action',
    shown: 'cx-activity-inspector [role=alert]',
    show: async (e) => {
      await e.openActivity();
      await e.select('split');
      const type = document.querySelector<HTMLSelectElement>('cx-activity-inspector [name=type]')!;
      type.value = 'action';
      type.dispatchEvent(new Event('change'));
      await e.settle();
      await e.click('cx-activity-inspector [type=submit]');
    },
  },
  {
    name: 'the name of a decision being typed',
    shown: 'cx-activity-canvas .rename',
    show: async (e) => {
      await e.openActivity();
      await e.select('paid');
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
      await vi.waitFor(() =>
        expect(document.querySelector('cx-activity-canvas .rename')).not.toBeNull(),
      );
      await e.settle();
    },
  },
  {
    name: 'the name of a component added with N',
    shown: 'cx-component-canvas .rename',
    show: async (e) => {
      await e.openComponent();
      await e.select('web');
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', cancelable: true }));
      await vi.waitFor(() =>
        expect(document.querySelector('cx-component-canvas .rename')).not.toBeNull(),
      );
    },
  },
  { name: 'a use case diagram', shown: '.element-actor', show: (e) => e.openUseCase() },
  {
    name: 'an empty use case diagram',
    shown: 'cx-use-case-canvas .empty-diagram button',
    show: (e) => e.openUseCase('kind: use-case-diagram\nversion: 1\nname: Empty\n'),
  },
  {
    name: 'the inspector of a use case',
    shown: 'cx-use-case-inspector .entries button',
    show: async (e) => {
      await e.openUseCase();
      await e.select('order');
    },
  },
  {
    name: 'the inspector of an actor',
    shown: 'cx-use-case-inspector [name=stereotype]',
    show: async (e) => {
      await e.openUseCase();
      await e.select('customer');
    },
  },
  {
    name: 'the inspector of a system',
    shown: 'cx-use-case-inspector [name=description]',
    show: async (e) => {
      await e.openUseCase();
      await e.select('shop');
    },
  },
  {
    name: 'the inspector of a relation of use cases',
    shown: 'cx-use-case-inspector [name=label]',
    show: async (e) => {
      await e.openUseCase();
      await e.select('includes');
    },
  },
  {
    name: 'the inspector of several use cases',
    shown: 'cx-use-case-inspector [data-action="move-into"]',
    show: async (e) => {
      await e.openUseCase();
      await e.select('order', 'pay');
    },
  },
  {
    name: 'the choice of the kind of a relation of use cases',
    shown: 'cx-relation-choice dialog[open]',
    show: async (e) => {
      await e.openUseCase();
      e.fixture.debugElement
        .query(By.css('cx-canvas'))
        .triggerEventHandler('connectRequested', { sourceId: 'order', targetId: 'pay' });
      await e.settle();
    },
  },
  {
    name: 'the name of a use case added with N',
    shown: 'cx-use-case-canvas .rename',
    show: async (e) => {
      await e.openUseCase();
      await e.select('pay');
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', cancelable: true }));
      await vi.waitFor(() =>
        expect(document.querySelector('cx-use-case-canvas .rename')).not.toBeNull(),
      );
    },
  },
  {
    name: 'the name of a use case being typed',
    shown: 'cx-use-case-canvas .rename',
    show: async (e) => {
      await e.openUseCase();
      await e.select('pay');
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
      await vi.waitFor(() =>
        expect(document.querySelector('cx-use-case-canvas .rename')).not.toBeNull(),
      );
      await e.settle();
    },
  },
  { name: 'a C4 diagram', shown: '.look-database', show: (e) => e.openC4() },
  {
    name: 'an empty C4 diagram',
    shown: 'cx-c4-canvas .empty-diagram button',
    show: (e) => e.openC4('kind: c4-diagram\nversion: 1\nname: Empty\n'),
  },
  {
    name: 'the inspector of an element of a C4 diagram',
    shown: 'cx-c4-inspector [name=name]',
    show: async (e) => {
      await e.openC4();
      await e.select('web');
    },
  },
  {
    name: 'the inspector of a boundary with content of a C4 diagram',
    shown: 'cx-c4-inspector .hint',
    show: async (e) => {
      await e.openC4();
      await e.select('platform');
    },
  },
  {
    name: 'the inspector of a relation of a C4 diagram',
    shown: 'cx-c4-inspector [name=technology]',
    show: async (e) => {
      await e.openC4();
      await e.select('uses');
    },
  },
  {
    name: 'the inspector of several elements of a C4 diagram, to put them into a boundary',
    shown: 'cx-c4-inspector [name=parent]',
    show: async (e) => {
      await e.openC4();
      await e.select('web', 'customer');
    },
  },
  { name: 'a component diagram', shown: '.element-circle', show: (e) => e.openComponent() },
  {
    name: 'an empty component diagram',
    shown: 'cx-component-canvas .empty-diagram button',
    show: (e) => e.openComponent('kind: component-diagram\nversion: 1\nname: Empty\n'),
  },
  {
    name: 'the inspector of a component',
    shown: 'cx-component-inspector [name=stereotype]',
    show: async (e) => {
      await e.openComponent();
      await e.select('orders');
    },
  },
  {
    name: 'the inspector of an interface of a component diagram',
    shown: 'cx-component-inspector .entries button',
    show: async (e) => {
      await e.openComponent();
      await e.select('api');
    },
  },
  {
    name: 'the inspector of a relation of a component diagram',
    shown: 'cx-component-inspector [name=label]',
    show: async (e) => {
      await e.openComponent();
      await e.select('requires');
    },
  },
  {
    name: 'the inspector of several components, to put them into another',
    shown: 'cx-component-inspector [name=parent]',
    show: async (e) => {
      await e.openComponent();
      await e.select('cart', 'web');
    },
  },
  {
    name: 'the name of a component being typed',
    shown: 'cx-component-canvas .rename',
    show: async (e) => {
      await e.openComponent();
      await e.select('web');
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
      await vi.waitFor(() =>
        expect(document.querySelector('cx-component-canvas .rename')).not.toBeNull(),
      );
      await e.settle();
    },
  },
  {
    name: 'the choice of the kind of a relation of components',
    shown: 'cx-relation-choice dialog[open]',
    show: async (e) => {
      await e.openComponent();
      e.fixture.debugElement
        .query(By.css('cx-canvas'))
        .triggerEventHandler('connectRequested', { sourceId: 'web', targetId: 'api' });
      await e.settle();
    },
  },
  {
    name: 'the name of an element added with N to a C4 diagram',
    shown: 'cx-c4-canvas .rename',
    show: async (e) => {
      await e.openC4();
      await e.select('db');
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'n', bubbles: true, cancelable: true }),
      );
      await vi.waitFor(() => expect(document.querySelector('cx-c4-canvas .rename')).not.toBeNull());
      await e.settle();
    },
  },
  {
    name: 'the text of a relation of a C4 diagram being edited',
    shown: 'cx-c4-canvas .rename',
    show: async (e) => {
      await e.openC4();
      await e.select('uses');
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
      await vi.waitFor(() => expect(document.querySelector('cx-c4-canvas .rename')).not.toBeNull());
      await e.settle();
    },
  },
  { name: 'a deployment diagram', shown: '.node-box', show: (e) => e.openDeployment() },
  {
    name: 'the legend of a deployment diagram',
    shown: 'cx-deployment-canvas cx-relation-legend li',
    show: (e) => e.openDeployment(),
  },
  {
    name: 'an empty deployment diagram',
    shown: 'cx-deployment-canvas .empty-diagram button',
    show: (e) => e.openDeployment('kind: deployment-diagram\nversion: 1\nname: Empty\n'),
  },
  {
    name: 'the inspector of a node of a deployment diagram',
    shown: 'cx-deployment-inspector [name=stereotype]',
    show: async (e) => {
      await e.openDeployment();
      await e.select('cluster');
    },
  },
  {
    name: 'the inspector of an artifact of a deployment diagram',
    shown: 'cx-deployment-inspector [name=type]',
    show: async (e) => {
      await e.openDeployment();
      await e.select('orders');
    },
  },
  {
    name: 'the inspector of several elements of a deployment diagram, to put them into a node',
    shown: 'cx-deployment-inspector [name=parent]',
    show: async (e) => {
      await e.openDeployment();
      await e.select('config', 'database');
    },
  },
  {
    name: 'the inspector of a relation of a deployment diagram',
    shown: 'cx-deployment-inspector [name=label]',
    show: async (e) => {
      await e.openDeployment();
      await e.select('stores');
    },
  },
  {
    name: 'the name of a node added with N to a deployment diagram',
    shown: 'cx-deployment-canvas .rename',
    show: async (e) => {
      await e.openDeployment();
      await e.select('database');
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', cancelable: true }));
      await vi.waitFor(() =>
        expect(document.querySelector('cx-deployment-canvas .rename')).not.toBeNull(),
      );
    },
  },
  {
    name: 'the label of a relation of a deployment diagram being edited',
    shown: 'cx-deployment-canvas .rename',
    show: async (e) => {
      await e.openDeployment();
      await e.select('stores');
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
      await vi.waitFor(() =>
        expect(document.querySelector('cx-deployment-canvas .rename')).not.toBeNull(),
      );
      await e.settle();
    },
  },
  {
    name: 'the name of an artifact being typed',
    shown: 'cx-deployment-canvas .rename',
    show: async (e) => {
      await e.openDeployment();
      await e.select('config');
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
      await vi.waitFor(() =>
        expect(document.querySelector('cx-deployment-canvas .rename')).not.toBeNull(),
      );
      await e.settle();
    },
  },
  { name: 'a sequence diagram', shown: '.cx-seq-reference', show: (e) => e.openSequence() },
  {
    name: 'an empty sequence diagram',
    shown: 'cx-sequence-canvas .empty',
    show: (e) => e.openSequence('kind: sequence-diagram\nversion: 1\nname: Empty\n'),
  },
  {
    name: 'a selected message of a sequence diagram, with the actions on it',
    shown: 'cx-sequence-canvas [aria-label="Fragments and notes"]',
    show: sequenceSelected('first'),
  },
  {
    name: 'a message of a sequence diagram being added',
    shown: 'cx-sequence-canvas .new-message',
    show: async (e) => {
      await sequenceSelected('a')(e);
      await e.click('cx-sequence-canvas .plus');
    },
  },
  {
    name: 'the name of a participant being typed',
    shown: 'cx-sequence-canvas textarea.rename',
    show: async (e) => {
      await sequenceSelected('a')(e);
      e.element
        .querySelector('cx-sequence-canvas f-flow')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
      await e.settle();
    },
  },
  {
    name: 'the inspector of a participant',
    shown: 'cx-sequence-inspector [name=kind]',
    show: sequenceSelected('a'),
  },
  {
    name: 'the inspector of a message',
    shown: 'cx-sequence-inspector [name=activate]',
    show: sequenceSelected('first'),
  },
  {
    name: 'the inspector of a reference',
    shown: 'cx-sequence-inspector [name=over]',
    show: sequenceSelected('again'),
  },
  {
    name: 'the inspector of a fragment',
    shown: 'cx-sequence-inspector [name=branch]',
    show: sequenceSelected('@messages[2]'),
  },
  {
    name: 'the inspector of a note',
    shown: 'cx-sequence-inspector [name=after]',
    show: sequenceSelected('@notes[0]'),
  },
  {
    name: 'the inspector of several elements of a sequence diagram',
    shown: 'cx-sequence-inspector cx-inspector-frame footer',
    show: sequenceSelected('first', 'second'),
  },
  {
    name: 'the walkthrough panel at the first message',
    shown: 'cx-walkthrough-panel .text',
    show: walkthrough(),
  },
  {
    name: 'the walkthrough panel at the choice of a branch',
    shown: 'cx-walkthrough-panel [data-branch]',
    show: walkthrough('[data-walk=next]'),
  },
  {
    name: 'the walkthrough panel at the end',
    shown: 'cx-walkthrough-panel [data-walk=next][aria-disabled=true]',
    show: walkthrough('[data-walk=next]', '[data-branch]', '[data-walk=end]'),
  },
  {
    name: 'the search field with its hits',
    shown: 'cx-find [role=search]',
    show: async (e) => {
      await e.open();
      await e.click('[data-action=find]');
      const field = e.element.querySelector<HTMLInputElement>('cx-find input')!;
      field.value = 'o';
      field.dispatchEvent(new Event('input'));
      await e.settle();
      expect(e.element.querySelector('cx-find [role=status]')!.textContent).toContain('hits');
    },
  },
  {
    name: 'the export menu',
    shown: 'cx-export-menu [role=dialog] li',
    show: async (e) => {
      await e.open();
      await e.click('[data-action=export]');
    },
  },
  {
    name: 'the layout menu',
    shown: 'cx-layout-menu [role=menu]',
    show: async (e) => {
      await e.open();
      await e.click('[data-action=layout]');
    },
  },
  {
    name: 'the grid menu',
    shown: 'cx-grid-menu [role=menu]',
    show: async (e) => {
      await e.open();
      await e.click('[data-action=grid]');
    },
  },
  {
    name: 'the problems menu',
    shown: 'cx-problems-menu .finding',
    show: async (e) => {
      const model = await parse(SAMPLE);
      // Relations to a class that is not there: something to point out.
      await e.open({ ...model, relations: model.relations.map((r) => ({ ...r, to: 'gone' })) });
      await e.click('[data-action=problems]');
    },
  },
  {
    name: 'the keyboard shortcuts dialog',
    shown: 'cx-shortcuts-dialog dialog[open]',
    show: async (e) => {
      await e.open();
      await e.click('[data-action=shortcuts]');
    },
  },
  {
    name: 'the source panel',
    shown: 'cx-source-panel .status',
    show: async (e) => {
      await e.open();
      await e.click('.source-toggle');
    },
  },
  {
    name: 'a notice and an error about the document',
    shown: '.pill.error',
    show: async (e) => {
      const { store } = await e.open();
      store.setNotice('A notice.');
      store.setError('An error.');
      const messages = TestBed.createComponent(DocumentMessages);
      document.body.append(messages.nativeElement);
      await e.settle();
    },
  },
  {
    name: 'the banner of an unexpected error',
    shown: '.banner [role=alert]',
    show: async (e) => {
      await e.open();
      TestBed.inject(AppErrors).report(new Error('Broken.'));
      const banner = TestBed.createComponent(ErrorBanner);
      document.body.append(banner.nativeElement);
      await e.settle();
    },
  },
];

const style = document.createElement('style');

const clear = () => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
};

beforeAll(() => {
  style.textContent = themeCss;
  document.head.append(style);
});
// The first diagram and the first run of axe take seconds on a busy machine, later ones a fraction
// of that. Done here, that time does not count against the limit of the first test.
beforeAll(async () => {
  const editor = await openEditor();
  await editor.open();
  await axeFindings();
  clear();
}, 60_000);
afterAll(() => style.remove());
afterEach(() => {
  vi.unstubAllGlobals();
  clear();
});

describe.each(THEMES)('accessibility, %s theme', (theme) => {
  const views = VIEWS.filter(({ themed }) => WHOLE || theme === 'light' || themed);

  it.each(views)('has no axe findings in $name', async ({ show, shown, drafts }) => {
    const editor = await openEditor(drafts);
    TestBed.inject(Theme).choose(theme);
    await editor.settle();
    await show(editor);
    expect(document.documentElement.classList.contains('app-dark')).toBe(theme !== 'light');
    // What is checked is really there: an axe run over an empty page finds nothing.
    expect(document.querySelector(shown)).not.toBeNull();
    expect(await axeFindings()).toEqual([]);
  });
});

describe('WCAG 2.2: 2.4.3 focus order', () => {
  const close = {
    Escape: (dialog: HTMLElement) =>
      dialog.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true })),
    Cancel: (dialog: HTMLElement) =>
      dialog.querySelector<HTMLButtonElement>('.actions button')!.click(),
    'a choice': (dialog: HTMLElement) =>
      dialog.querySelector<HTMLButtonElement>('[data-start=empty]')!.click(),
  };

  it.each(Object.keys(close) as (keyof typeof close)[])(
    'returns the focus to New after %s in the new diagram dialog',
    async (way) => {
      const editor = await openEditor();
      // As in the header of a program: it stays when a document is open.
      const header = TestBed.createComponent(FileActions);
      document.body.append(header.nativeElement);
      await editor.settle();
      const opener = (header.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
        '[data-file=new]',
      )!;
      opener.focus();
      opener.click();
      await editor.settle();
      const dialog = document.querySelector<HTMLElement>('cx-new-dialog')!;
      dialog.querySelector<HTMLButtonElement>('button')!.focus();

      close[way](dialog);
      await editor.settle();

      expect(document.querySelector('cx-new-dialog')).toBeNull();
      expect(document.activeElement).toBe(opener);
    },
  );
});

describe('WCAG 2.2: 2.5.8 target size', () => {
  it.each(VIEWS)('has targets of at least 24×24 px in $name', async ({ show, shown, drafts }) => {
    const editor = await openEditor(drafts);
    await show(editor);
    expect(document.querySelector(shown)).not.toBeNull();
    expect(smallTargets()).toEqual([]);
  });

  // Targets that are not elements of the list: only their style can be read.
  it('gives the line handles of the canvas and the resizer of the source panel room', async () => {
    const editor = await openEditor();
    await editor.open();
    await editor.click('.source-toggle');
    const css = [...document.querySelectorAll('style')].map((s) => s.textContent).join('\n');
    expect(css).toMatch(/\.cx-dot[^{}]*::?after\s*\{[^}]*inset:\s*-8px/);
    // `apps/web/e2e/line-handles.spec.ts` measures what is left of it beside the node.
    expect(css).toMatch(/\.f-selected \.f-connection-drag-handle\s*\{[^}]*stroke-width:\s*28px/);
    expect(getComputedStyle(document.querySelector('.resizer')!).width).toBe('24px');
  });

  it('notices a target that a style makes smaller', () => {
    const own = document.createElement('style');
    own.textContent = '.tiny { min-width: 0; min-height: 0; width: 16px; height: 16px; }';
    document.head.append(own);
    document.body.innerHTML = '<button class="tiny" aria-label="Tiny"></button>';
    expect(smallTargets()).toEqual(['button.tiny "Tiny" 16×16']);
    own.remove();
  });
});
