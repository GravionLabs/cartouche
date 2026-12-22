import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Canvas, CanvasNodeTemplate } from '@gravionlabs/cartouche-editor';
import { cardCount, createCards } from './cards';

/** The development page: class-like cards with connections, to measure the canvas. */
@Component({
  selector: 'app-cards-page',
  imports: [Canvas, CanvasNodeTemplate],
  templateUrl: './cards-page.html',
  styleUrl: './cards-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CardsPage {
  /** The query parameter `count`. */
  readonly count = input<string>();

  protected readonly diagram = computed(() => createCards(cardCount(this.count())));
}
