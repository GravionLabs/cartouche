// What a canvas does with a line that was let go on the empty canvas, in the kinds whose elements
// lie in others: it asks for the type where several fit, and for the kind of relation where the ends
// allow several, then adds both and has the element named.
import { DestroyRef, ElementRef, inject, signal } from '@angular/core';
import type { Canvas } from '../canvas/canvas';
import type { CanvasOpenLine } from '../canvas/canvas-model';
import { GridPreference } from '../canvas/grid-preference';
import { ViewMode } from '../canvas/view-mode';
import type { DocumentStore } from '../documents/document-store';
import type { Selection } from '../documents/view-state';
import type { NestedElement } from './nested-changes';
import { addedNext, nextEndsOf, type NextRules, nextTypesOf } from './next-changes';
import type { NextElement, NextElementMenu } from './next-element-menu';
import type { RelationOption } from './relation-choice';

/** What only the kind knows. */
export interface NextOnLineKind<D, E extends NestedElement, T extends string, K extends string> {
  readonly rules: NextRules<D, E, T, K>;
  /** The menu in the template of the canvas. */
  menu(): NextElementMenu<T>;
  labelOf(type: T): string;
  /** How the dialog shows a kind; only needed where the rules ask. */
  option?(kind: K, from: string, to: string): RelationOption<K>;
}

/** What a canvas gives it. */
export interface NextOnLineOptions<
  D,
  E extends NestedElement,
  T extends string,
  K extends string,
> extends NextOnLineKind<D, E, T, K> {
  readonly store: DocumentStore<D>;
  readonly selection: Selection;
  canvas(): Canvas;
  announce(message: string): void;
  /** Opens the field for the name of the new element and tells of it; `told` has no final period. */
  name(id: string, relationId: string, told: string): void;
}

/** The dialog that waits for the kind of relation; nothing is added yet. */
interface Asked<T, K extends string> {
  readonly line: CanvasOpenLine;
  readonly type: T;
  readonly from: string;
  readonly to: string;
  readonly options: readonly RelationOption<K>[];
}

/** Made in a field of the canvas component, which gives it the element. */
export class NextOnLine<D, E extends NestedElement, T extends string, K extends string> {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly grid = inject(GridPreference);
  private readonly viewMode = inject(ViewMode);
  private adding: ReturnType<typeof setTimeout> | undefined;

  private readonly offered = signal<readonly NextElement<T>[]>([]);
  /** The entries of the menu. */
  readonly elements = this.offered.asReadonly();
  private readonly waiting = signal<Asked<T, K> | undefined>(undefined);
  readonly asked = this.waiting.asReadonly();

  constructor(private readonly of: NextOnLineOptions<D, E, T, K>) {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.adding));
  }

  /** A line was let go on the empty canvas. */
  letGo(line: CanvasOpenLine): void {
    clearTimeout(this.adding);
    if (this.unchangeable()) return;
    const { menu, reason, types } = nextTypesOf(this.of.rules, this.of.store.model(), line);
    if (reason) this.of.announce(`No relation from ${this.nameOf(line.sourceId)}: ${reason}`);
    if (!menu) return;
    if (types.length === 1) {
      // After the click that follows the release, which would select anew.
      this.adding = setTimeout(() => this.chosen(line, types[0]!));
      return;
    }
    this.offered.set(types.map((type) => ({ type, label: this.of.labelOf(type) })));
    this.of.menu().open(line, this.element.querySelector<HTMLElement>('f-flow')!);
  }

  /** The type of the element is settled. */
  chosen(line: CanvasOpenLine, type: T): void {
    // Also what has changed while the menu was open.
    if (this.unchangeable()) return;
    const { rules, store } = this.of;
    const ends = nextEndsOf(rules, store.model(), line.sourceId, type);
    if (!ends) return;
    if (!ends.asks) {
      this.add(line, type, ends.kinds[0]!);
      return;
    }
    const from = rules.nesting.nameOf(ends.from);
    const to = rules.nesting.nameOf(ends.to);
    const options = ends.kinds.map((kind) => this.of.option!(kind, from, to));
    this.waiting.set({ line, type, from, to, options });
  }

  /** The dialog was answered. */
  choose(kind: K): void {
    const asked = this.waiting();
    this.waiting.set(undefined);
    if (asked && !this.unchangeable()) this.add(asked.line, asked.type, kind);
  }

  cancel(): void {
    this.waiting.set(undefined);
    this.of.announce('Nothing added');
  }

  private add({ sourceId, at }: CanvasOpenLine, type: T, kind: K): void {
    const { rules, store } = this.of;
    const gap = this.grid.snap() ? this.grid.gap() : undefined;
    let added: { id?: string; relationId?: string } = {};
    store.apply((model) => {
      const result = addedNext(rules, model, { sourceId, type, kind, at, gap });
      added = result;
      return result.diagram;
    });
    const { id, relationId } = added;
    if (id === undefined || relationId === undefined) return;
    this.of.selection.set([id]);
    this.of.canvas().revealWhenDrawn(rules.nesting.rects(store.model()).get(id)!);
    this.of.name(id, relationId, `${this.nameOf(id)} added after ${this.nameOf(sourceId)}`);
  }

  private nameOf(id: string): string {
    const { nesting } = this.of.rules;
    const element = nesting.elements(this.of.store.model()).find((e) => e.id === id);
    return element ? nesting.nameOf(element) : id;
  }

  private unchangeable(): boolean {
    return this.viewMode.on() || this.of.store.locked();
  }
}
