import { type EnvironmentProviders, InjectionToken, type Provider, type Type } from '@angular/core';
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
}

/** The kinds the editor offers; empty unless a program registers some. */
export const EDITOR_KINDS = new InjectionToken<readonly DiagramEditorKind[]>('EditorKinds', {
  factory: () => [],
});

export function provideEditorKinds(...kinds: readonly DiagramEditorKind[]): Provider {
  return { provide: EDITOR_KINDS, useValue: kinds };
}
