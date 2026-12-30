// Copied and adapted from Ariadne (https://github.com/GravionLabs/ariadne):
// apps/web/src/app/document-registry.ts at commit 58d8016414153d1d95d87b334252690f5e75b6d6.

import {
  afterNextRender,
  computed,
  createEnvironmentInjector,
  EnvironmentInjector,
  inject,
  Injectable,
  runInInjectionContext,
  type Signal,
  signal,
} from '@angular/core';
import { annotationTexts } from '../canvas/canvas-annotations';
import { CanvasControls } from '../canvas/canvas-controls';
import type { FileRef } from '../host/host';
import { withAnnotationCommands, withNoteLayout } from './annotation-commands';
import { DOCUMENT_INIT, type DocumentInit, DocumentStore } from './document-store';
import type {
  CommandContribution,
  DiagramEditorKind,
  DiagramEditorModule,
  DetailsContribution,
  LayoutContribution,
  SearchableElement,
} from './editor-kind';
import { DocumentFindings } from './findings';
import { SETTINGS_TAB_ID } from './settings-tab';
import { DocumentView, Selection, SourceDraft } from './view-state';

/** One open document. Its stores live in `injector` and die with it. */
export interface OpenDocument {
  readonly id: string;
  readonly module: DiagramEditorModule;
  readonly injector: EnvironmentInjector;
  readonly store: DocumentStore;
  /** What the kind adds to the toolbar, with the commands for notes and frames where it has them. */
  readonly commands: readonly CommandContribution[];
  /** Set for a kind the user can arrange. */
  readonly layout?: LayoutContribution;
  /** Set for a kind whose name and description can be edited over the canvas. */
  readonly details?: DetailsContribution;
  /** Set for a kind whose elements, or whose notes and frames, can be found by their texts. */
  readonly searchable?: Signal<readonly SearchableElement[]>;
}

export interface OpenContent<T> {
  readonly model: T;
  readonly name: string;
  readonly unsaved?: boolean;
  readonly file?: FileRef;
  readonly draftId?: string;
  readonly base?: string;
  readonly schemaLine?: string | null;
  readonly diverged?: boolean;
}

const UNTITLED = 'Untitled';

/**
 * The open documents and the one shown. Each document has its own environment injector with its own
 * stores (ADR 0025 of Ariadne), so changing the tab copies nothing.
 *
 * After the documents there may be the settings tab ({@link SETTINGS_TAB_ID}), which is no document:
 * it is not among `documents`, never dirty, and while it is shown no document is active.
 */
@Injectable({ providedIn: 'root' })
export class DocumentRegistry {
  private readonly parent = inject(EnvironmentInjector);
  private readonly state = signal<{
    readonly documents: readonly OpenDocument[];
    readonly activeId: string | null;
  }>({ documents: [], activeId: null });
  private readonly settings = signal<'closed' | 'behind' | 'shown'>('closed');
  private lastId = 0;
  private choices = 0;

  /**
   * How often a document was brought to the front by the user or what they asked for, not by one that
   * only brings back an earlier session.
   */
  get chosen(): number {
    return this.choices;
  }

  readonly documents = computed(() => this.state().documents);
  readonly activeId = computed(() => this.state().activeId);
  /**
   * The document that is shown, or was before the settings tab came in front of it; `null` when none
   * is open. For what a user rescues or remembers; whatever acts on a document asks `active`.
   */
  readonly current = computed(() => {
    const { documents, activeId } = this.state();
    return documents.find((document) => document.id === activeId) ?? null;
  });
  /** The document shown; `null` when none is open and while the settings tab is shown. */
  readonly active = computed(() => (this.settingsShown() ? null : this.current()));
  readonly settingsOpen = computed(() => this.settings() !== 'closed');
  readonly settingsShown = computed(() => this.settings() === 'shown');
  /** The ids of the tabs in their order: the documents, then the settings tab while it is open. */
  readonly tabIds = computed(() => [
    ...this.documents().map(({ id }) => id),
    ...(this.settingsOpen() ? [SETTINGS_TAB_ID] : []),
  ]);
  /** The id of the tab shown. */
  readonly shownTab = computed(() => (this.settingsShown() ? SETTINGS_TAB_ID : this.activeId()));
  readonly anyDirty = computed(() => this.documents().some((document) => document.store.dirty()));

  /** A new, empty document of a kind, shown. */
  async create<T>(editor: DiagramEditorKind<T>): Promise<OpenDocument> {
    const module = await editor.load();
    const name = this.untitled();
    return this.openLoaded(module, { model: module.kind.create(name), name });
  }

  /** A document with a model that was read from somewhere, shown. */
  async open<T>(editor: DiagramEditorKind<T>, content: OpenContent<T>): Promise<OpenDocument> {
    return this.openLoaded(await editor.load(), content);
  }

  /** `restoring`: an earlier session is brought back, which is no choice of the user. */
  activate(id: string, restoring = false): void {
    if (this.documents().some((document) => document.id === id)) {
      if (!restoring) {
        this.choices++;
        this.hideSettings();
      }
      this.state.update((state) => ({ ...state, activeId: id }));
    }
  }

  /** Shows a tab of `tabIds`, chosen by the user. */
  showTab(id: string): void {
    if (id !== SETTINGS_TAB_ID) this.activate(id);
    else if (this.settingsOpen()) this.openSettings();
  }

  /** Opens the settings tab, once, and shows it. */
  openSettings(): void {
    this.settings.set('shown');
  }

  /** Closes the settings tab; the last document is shown if it was the one shown. */
  closeSettings(): void {
    const last = this.documents().at(-1);
    if (this.settingsShown() && last) this.activate(last.id);
    this.settings.set('closed');
  }

  private hideSettings(): void {
    if (this.settingsShown()) this.settings.set('behind');
  }

  /**
   * Closes a document and destroys its injector, without asking; the neighbour is shown if it was the
   * one shown.
   */
  close(id: string): void {
    const { documents, activeId } = this.state();
    const index = documents.findIndex((document) => document.id === id);
    const closed = documents[index];
    if (!closed) return;
    const rest = documents.filter((document) => document !== closed);
    const next = activeId === id ? (rest[Math.min(index, rest.length - 1)]?.id ?? null) : activeId;
    this.state.set({ documents: rest, activeId: next });
    // Its editor may still be mounted until the next render, and must not see destroyed stores.
    afterNextRender(() => closed.injector.destroy(), { injector: this.parent });
  }

  /**
   * Puts these documents in this order, at the places they have among all; the others stay where
   * they are.
   */
  arrange(ids: readonly string[]): void {
    this.state.update((state) => {
      const ordered = [...new Set(ids)].flatMap(
        (id) => state.documents.find((document) => document.id === id) ?? [],
      );
      const members = new Set(ordered);
      let next = 0;
      const documents = state.documents.map((document) =>
        members.has(document) ? ordered[next++]! : document,
      );
      return { ...state, documents };
    });
  }

  /**
   * As {@link open}, at once, for a kind whose module is loaded already. `behind`: a document of an
   * earlier session, which is shown only if none is.
   */
  openLoaded<T>(
    module: DiagramEditorModule<T>,
    content: OpenContent<T>,
    behind = false,
  ): OpenDocument {
    const id = `document-${++this.lastId}`;
    const init: DocumentInit<T> = { ...content, id, kind: module.kind };
    const injector = createEnvironmentInjector(
      [
        { provide: DOCUMENT_INIT, useValue: init },
        DocumentStore,
        Selection,
        DocumentView,
        SourceDraft,
        CanvasControls,
        DocumentFindings,
        ...module.providers,
      ],
      this.parent,
    );
    const commands = runInInjectionContext(injector, () =>
      withAnnotationCommands(module.commands?.() ?? []),
    );
    const ownLayout = runInInjectionContext(injector, () => module.layout?.());
    const details = runInInjectionContext(injector, () => module.details?.());
    const store = injector.get(DocumentStore);
    const layout = withNoteLayout(store, ownLayout);
    const own = runInInjectionContext(injector, () => module.searchable?.());
    const { annotations } = store.kind;
    // The notes and frames after the elements, so that no kind has to give them.
    const searchable =
      annotations &&
      computed(() => [...(own?.() ?? []), ...annotationTexts(annotations, store.model())]);
    const document = {
      id,
      module,
      injector,
      store,
      commands,
      layout,
      details,
      searchable: searchable ?? own,
    };
    this.state.update(({ documents, activeId }) => ({
      documents: [...documents, document],
      activeId: behind ? (activeId ?? id) : id,
    }));
    if (!behind) {
      this.choices++;
      this.hideSettings();
    }
    return document;
  }

  /** `Untitled`, then `Untitled 2` and so on, skipping the names of open documents. */
  private untitled(): string {
    const taken = new Set(this.documents().map((document) => document.store.name()));
    let name = UNTITLED;
    for (let n = 2; taken.has(name); n++) name = `${UNTITLED} ${n}`;
    return name;
  }
}
