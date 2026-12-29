import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { DocumentRegistry, Shell } from '@gravionlabs/cartouche-editor';
import { RightPanelState } from '../right-panel-state';
import { cardCount } from './cards';
import { cardsEditor } from './cards-kind';

/** The development page: class-like cards with connections in the editor, to measure the canvas. */
@Component({
  selector: 'app-cards-page',
  imports: [Shell],
  template:
    '<cx-shell icon="icon.svg" [dockedInspector]="panel.docked()" [dockedSource]="panel.docked()" />',
  styles: ':host { display: block; height: 100%; }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CardsPage {
  /** The query parameter `count`. */
  readonly count = input<string>();

  protected readonly panel = inject(RightPanelState);
  private readonly registry = inject(DocumentRegistry);

  constructor() {
    // One document per value of `count`, closed with the value or with the page.
    effect((onCleanup) => {
      const count = cardCount(this.count());
      let gone = false;
      let id: string | null = null;
      untracked(() => this.registry.open(cardsEditor, { model: { count }, name: 'Cards' }))
        .then((document) => {
          if (gone) this.registry.close(document.id);
          else id = document.id;
        })
        .catch((error: unknown) => console.error(error));
      onCleanup(() => {
        gone = true;
        if (id !== null) untracked(() => this.registry.close(id as string));
      });
    });
  }
}
