import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from '@angular/core';
import type { State, StateDiagram, Transition } from '@gravionlabs/cartouche-uml';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { InspectorFrame } from '../../inspector/inspector-frame';
import { InspectorSection } from '../../inspector/inspector-section';
import { removeElements, renameState } from './state-changes';
import { stateName, TYPE_TEXTS } from './state-texts';

// Material Icons (Apache 2.0): "schema", "crop_square", "trending_flat" and "select_all".
const ICONS = {
  diagram: 'M14 9v2h-3V9H8.5V7H11V1H4v6h2.5v2H4v6h2.5v2H4v6h7v-6H8.5v-2H11v-2h3v2h7V9z',
  state:
    'M18 4H6c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H6V6h12v12z',
  transition: 'M22 12l-4-4v3H3v2h15v3z',
  several:
    'M3 5h2V3c-1.1 0-2 .9-2 2zm0 8h2v-2H3v2zm4 8h2v-2H7v2zM3 9h2V7H3v2zm10-6h-2v2h2V3zm6 0v2h2c0-1.1-.9-2-2-2zM5 21v-2H3c0 1.1.9 2 2 2zm-2-4h2v-2H3v2zM9 3H7v2h2V3zm2 18h2v-2h-2v2zm8-8h2v-2h-2v2zm0 8c1.1 0 2-.9 2-2h-2v2zm0-12h2V7h-2v2zm0 8h2v-2h-2v2zm-4 4h2v-2h-2v2zm0-16h2V3h-2v2zM7 17h10V7H7v10zm2-8h6v6H9V9z',
} as const;

type Shown =
  | { readonly type: 'diagram'; readonly name: string }
  | { readonly type: 'state'; readonly element: State }
  | { readonly type: 'transition'; readonly element: Transition }
  | { readonly type: 'several'; readonly count: number };

/** The name of the selected state, or what is selected; else the name of the diagram. */
@Component({
  selector: 'cx-state-inspector',
  imports: [InspectorFrame, InspectorSection],
  templateUrl: './state-inspector.html',
  // The styles reach the frame.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StateInspector {
  private readonly store = inject<DocumentStore<StateDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);

  protected readonly icons = ICONS;
  protected readonly types = TYPE_TEXTS;
  protected readonly stateName = stateName;

  protected readonly shown = computed<Shown>(() => {
    const { name, states, transitions } = this.store.model();
    const found = this.selection.ids().flatMap((id): Shown[] => {
      const state = states.find((s) => s.id === id);
      if (state) return [{ type: 'state', element: state }];
      const transition = transitions.find((t) => t.id === id);
      return transition ? [{ type: 'transition', element: transition }] : [];
    });
    if (found.length > 1) return { type: 'several', count: found.length };
    return found[0] ?? { type: 'diagram', name };
  });

  /** What is shown, as a list: another element gets fields of its own. */
  protected readonly key = computed(() => {
    const shown = this.shown();
    return [shown.type === 'diagram' || shown.type === 'several' ? shown.type : shown.element.id];
  });

  protected nameOf(id: string): string {
    const state = this.store.model().states.find((s) => s.id === id);
    return state ? stateName(state) : id;
  }

  protected remove(): void {
    const ids = this.selection.ids();
    this.store.apply((model) => removeElements(model, ids));
    this.selection.clear();
  }

  protected close(): void {
    this.selection.clear();
  }

  /** A field that was emptied although it is needed gets its value back. */
  protected setName(id: string, field: HTMLInputElement): void {
    this.store.apply((model) => renameState(model, id, field.value));
    field.value = this.store.model().states.find((s) => s.id === id)?.name ?? '';
  }
}
