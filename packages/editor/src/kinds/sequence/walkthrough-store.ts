import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { type SequenceDiagram, walkSequenceDiagram } from '@gravionlabs/cartouche-uml';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import type { Reached } from './scene';

/** A chosen branch, and how many messages come before its `alt`. */
interface Chosen {
  readonly branch: number;
  readonly at: number;
}

interface State {
  /** The index of the current step; -1 before the first one. */
  readonly position: number;
  /** By the element id of the `alt`. */
  readonly choices: ReadonlyMap<string, Chosen>;
}

/**
 * The walkthrough of one document. While it runs the document is locked, so nothing is edited and
 * the file does not change; a change from outside the editor ends it. A choice holds as long as the reader is behind its `alt`: going back
 * before it asks again.
 */
@Injectable()
export class WalkthroughStore {
  private readonly store = inject<DocumentStore<SequenceDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);
  private readonly state = signal<State | undefined>(undefined);
  private release?: () => void;
  /** The model the walkthrough goes through. */
  private walked?: SequenceDiagram;

  constructor() {
    effect(() => {
      const model = this.store.model();
      untracked(() => {
        if (this.active() && model !== this.walked) this.end();
      });
    });
  }

  readonly active = computed(() => this.state() !== undefined);

  /** Whether there is something to walk through, and no walkthrough runs. */
  readonly available = computed(() => {
    if (this.active()) return false;
    const { steps, choice } = walkSequenceDiagram(this.store.model());
    return steps.length > 0 || choice !== undefined;
  });

  readonly walk = computed(() => {
    const choices = [...(this.state()?.choices ?? [])];
    return walkSequenceDiagram(
      this.store.model(),
      new Map(choices.map(([id, { branch }]) => [id, branch])),
    );
  });

  readonly position = computed(() => this.state()?.position ?? -1);
  readonly current = computed(() => this.walk().steps[this.position()]);
  /** The choice to make now: at the last step before an `alt`. */
  readonly choice = computed(() => {
    const { steps, choice } = this.walk();
    return this.position() === steps.length - 1 ? choice : undefined;
  });
  readonly canNext = computed(() => this.position() < this.walk().steps.length - 1);
  readonly canBack = computed(
    () =>
      this.position() > 0 ||
      (this.position() === 0 && [...this.state()!.choices.values()].some(({ at }) => at === 0)),
  );

  readonly reached = computed((): Reached | undefined => {
    if (!this.active()) return undefined;
    const seen = this.walk().steps.slice(0, this.position() + 1);
    return {
      current: this.current()?.message.id,
      seen: new Set(seen.map(({ message }) => message.id)),
    };
  });

  start(): void {
    if (!this.available()) return;
    this.release = this.store.lock();
    this.walked = this.store.model();
    this.selection.clear();
    this.toStart();
  }

  end(): void {
    this.state.set(undefined);
    this.release?.();
  }

  next(): void {
    if (this.canNext()) this.move(this.position() + 1);
  }

  back(): void {
    if (this.canBack()) this.move(this.position() - 1);
  }

  toStart(): void {
    const { steps } = walkSequenceDiagram(this.store.model());
    this.state.set({ position: steps.length > 0 ? 0 : -1, choices: new Map() });
  }

  /** To the last message that can be reached without another choice. */
  toEnd(): void {
    // Not by `move`: a chosen branch without messages lies behind the last one and stays chosen.
    const position = this.walk().steps.length - 1;
    this.state.update((state) => state && { ...state, position });
  }

  /** Takes a branch of the `alt` that follows and goes to its first message. */
  choose(branch: number): void {
    const choice = this.choice();
    const state = this.state();
    if (!choice || !state) return;
    const at = this.walk().steps.length;
    const choices = new Map(state.choices).set(choice.elementId, { branch, at });
    this.state.set({ ...state, choices });
    this.next();
  }

  /** Forgets the choices of each `alt` that is then ahead. */
  private move(position: number): void {
    this.state.update(
      (state) =>
        state && {
          position,
          choices: new Map([...state.choices].filter(([, { at }]) => at <= position)),
        },
    );
  }
}
