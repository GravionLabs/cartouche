import {
  type EnvironmentProviders,
  InjectionToken,
  type Provider,
  type Signal,
  type Type,
} from '@angular/core';
import type {
  Alignment,
  Axis,
  DiagramKind,
  Direction,
  Point,
  Spacing,
} from '@gravionlabs/cartouche-format';
import type { Shortcut } from '../shortcuts/shortcuts';

/** The editor part of a kind of diagram (ADR 0003). */
export interface DiagramEditorKind<T = unknown> {
  /** `id`, `label` and `filePatterns` of the kind, which the editor needs before the chunk is loaded. */
  readonly id: string;
  readonly label: string;
  readonly filePatterns: readonly string[];
  /**
   * The formats of the importers of the kind: the files it reads that are not documents of its own.
   */
  readonly imports?: readonly ImportFormat[];
  /** A lazy chunk; loaded before the first document of the kind is made or a file is read. */
  load(): Promise<DiagramEditorModule<T>>;
  /** What the kind is for, on its card in the dialog for new documents. */
  readonly description?: string;
  /** Documents to start from; the dialog offers them beside the empty one. */
  readonly samples?: readonly DiagramSample[];
}

/** A format of other tools, with the label and the file patterns of its importer. */
export interface ImportFormat {
  readonly label: string;
  readonly patterns: readonly string[];
}

export interface DiagramSample {
  /** The name of its file in `samples/` without `.uml.yaml`, unique across the kinds. */
  readonly id: string;
  /** The title in the dialog, and the name of the document made from it. */
  readonly name: string;
  /** What the sample shows, in one sentence. */
  readonly description: string;
  /** The text of the document, loaded when it is chosen. */
  load(): Promise<string>;
  /** Its diagram drawn small, loaded when the dialog shows the kind. */
  picture?(): Promise<SamplePicture>;
}

/** The drawing of a sample as the text of an SVG, once on light and once on dark ground. */
export interface SamplePicture {
  readonly light: string;
  readonly dark: string;
}

export interface DiagramEditorModule<T = unknown> {
  /** Reading, writing, layout and drawing of the kind, which are part of the chunk. */
  readonly kind: DiagramKind<T>;
  /** Gets the `DocumentStore`, the `Selection` and the `Host` by injection, as the inspector does. */
  readonly canvas: Type<unknown>;
  readonly inspector: Type<unknown>;
  /** One set per open document. */
  readonly providers: readonly (Provider | EnvironmentProviders)[];
  /**
   * The actions of the kind in the toolbar. Called once per open document, in its injector, so it can
   * inject the `DocumentStore`, the `Selection` and the providers above.
   */
  commands?(): readonly CommandContribution[];
  /**
   * The shortcuts only this kind has, which its canvas listens for; the dialog of the shortcuts
   * lists them for its documents. Those of its commands need not be repeated here.
   */
  readonly shortcuts?: readonly Shortcut[];
  /**
   * How the user arranges a document of the kind, for the layout menu of the toolbar; a kind without
   * leaves it out. Called as `commands` is.
   */
  layout?(): LayoutContribution;
  /**
   * The elements of a document the user can find by their texts, in the order of the hits; each id
   * is one of `kind.layout`. Notes and frames are added to them. A kind with neither has no search.
   * Called as `commands` is.
   */
  searchable?(): Signal<readonly SearchableElement[]>;
  /**
   * The name and description of a document, for the card over the canvas; a kind without leaves it
   * out. Called as `commands` is.
   */
  details?(): DetailsContribution;
}

/** An element of a diagram and the texts it is found by. */
export interface SearchableElement {
  readonly id: string;
  readonly texts: readonly string[];
}

/** The name and description of one document. Each call that changes one is one undo step. */
export interface DetailsContribution {
  readonly name: Signal<string>;
  /** Empty when there is none. */
  readonly description: Signal<string>;
  /** An empty name changes nothing. */
  setName(name: string): void;
  /** An empty text removes the description. */
  setDescription(description: string): void;
}

/** The direction and spacing of one document. Each call that changes it is one undo step. */
export interface LayoutContribution {
  readonly direction: Signal<Direction>;
  readonly spacing: Signal<Spacing>;
  /** Some position is given, so "lay out anew" has something to clear. */
  readonly arranged: Signal<boolean>;
  setDirection(direction: Direction): void;
  setSpacing(spacing: Spacing): void;
  /** Clears the given positions; the registry adds those of notes. */
  layOutAnew(): void;
  /** Aligning and distributing the selection; left out by a kind without. */
  readonly arrange?: ArrangeContribution;
}

/** Brings the selected elements of one document into line. Each call is one undo step. */
export interface ArrangeContribution {
  /** Enough is selected to align. */
  readonly canAlign: Signal<boolean>;
  /** Enough is selected to distribute. */
  readonly canDistribute: Signal<boolean>;
  align(alignment: Alignment): void;
  distribute(axis: Axis): void;
}

/**
 * Where a command sits: `edit`, `layout` and `problems` in the toolbar over the canvas, `edit` before
 * undo and redo; `bar` in the bar of the document, before "Source" (`ViewActions`).
 */
export type CommandGroup = 'edit' | 'layout' | 'problems' | 'bar';

/** One action a kind adds, e.g. delete or a walkthrough. */
export interface CommandContribution {
  /**
   * Unique in the toolbar; `undo`, `redo`, `view-mode`, `zoom-in`, `zoom-out`, `find`, `fit`,
   * `full-screen` and `shortcuts` are taken, and `add-note`, `add-frame` and `add-to-frame` by those
   * the registry adds for a kind with notes and frames. The command `delete` gets the keys of deleting the selection, and
   * the registry has it delete selected notes and frames too.
   */
  readonly id: string;
  /** The name of the button, also shown in its tooltip. */
  readonly label: string;
  /** The `d` of a 24×24 SVG path. */
  readonly icon: string;
  readonly group: CommandGroup;
  /**
   * Keys joined by `+`, e.g. `Mod+D` or `N`. The toolbar listens for them, and the tooltip and the
   * dialog of the shortcuts show them. Not for the group `bar`.
   */
  readonly shortcut?: string;
  /** Always enabled when left out. */
  readonly enabled?: Signal<boolean>;
  /** Why it is not enabled, in a few words; the toolbar and the context menu say it. */
  readonly disabledReason?: Signal<string | undefined>;
  /** For a command of the group `bar` that switches something on and off: it is on. */
  readonly pressed?: Signal<boolean>;
  /**
   * For a command of the group `edit` that acts on the selection: the context menu offers it on an
   * element. The others of the group, but `delete`, are offered on the empty canvas; with `too` it is
   * offered on both, and gets the place of the menu.
   */
  readonly onSelection?: boolean | 'too';
  /** Only the context menu gives a place; a command that adds nothing to a place leaves it aside. */
  run(place?: AddPlace): void;
}

/** Where the context menu wants what a command adds. */
export interface AddPlace {
  /** A point of the diagram, for the middle of the element. */
  readonly at: Point;
  /** The gap of the grid the element goes on; unset without snapping. */
  readonly gap?: number;
  /** To be called with the element that was added there, which is then named. */
  added(id: string): void;
}

/** The kinds the editor offers; empty unless a program registers some. */
export const EDITOR_KINDS = new InjectionToken<readonly DiagramEditorKind[]>('EditorKinds', {
  factory: () => [],
});

export function provideEditorKinds(...kinds: readonly DiagramEditorKind[]): Provider {
  return { provide: EDITOR_KINDS, useValue: kinds };
}
