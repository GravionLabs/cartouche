import {
  type EnvironmentProviders,
  InjectionToken,
  type Provider,
  type Signal,
  type Type,
} from '@angular/core';
import type { DiagramKind } from '@gravionlabs/cartouche-format';

/** The editor part of a kind of diagram (ADR 0003). */
export interface DiagramEditorKind<T = unknown> {
  readonly kind: DiagramKind<T>;
  /** A lazy chunk; loaded before the first document of the kind is made. */
  load(): Promise<DiagramEditorModule>;
}

export interface DiagramEditorModule {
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
}

/** Where a command sits in the toolbar; `edit` comes before undo and redo. */
export type CommandGroup = 'edit' | 'layout' | 'problems';

/** One action a kind adds to the toolbar, e.g. delete, layout or problems. */
export interface CommandContribution {
  /**
   * Unique in the toolbar; `undo`, `redo`, `zoom-in`, `zoom-out`, `fit`, `full-screen` and
   * `shortcuts` are taken. The command `delete` gets the keys of deleting the selection.
   */
  readonly id: string;
  /** The name of the button, also shown in its tooltip. */
  readonly label: string;
  /** The `d` of a 24×24 SVG path. */
  readonly icon: string;
  readonly group: CommandGroup;
  /**
   * Keys joined by `+`, e.g. `Mod+D` or `N`. The toolbar listens for them, and the tooltip and the
   * dialog of the shortcuts show them.
   */
  readonly shortcut?: string;
  /** Always enabled when left out. */
  readonly enabled?: Signal<boolean>;
  run(): void;
}

/** The kinds the editor offers; empty unless a program registers some. */
export const EDITOR_KINDS = new InjectionToken<readonly DiagramEditorKind[]>('EditorKinds', {
  factory: () => [],
});

export function provideEditorKinds(...kinds: readonly DiagramEditorKind[]): Provider {
  return { provide: EDITOR_KINDS, useValue: kinds };
}
