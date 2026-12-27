import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Selection } from '../../documents/view-state';
import { DOCKED_INSPECTOR } from '../../inspector/docked-inspector';

/**
 * Mind maps have no inspector yet: a node is changed on the canvas. A docked panel says so for a
 * selection, instead of saying that nothing is selected; over the canvas nothing is shown.
 */
@Component({
  selector: 'cx-mindmap-inspector',
  template: `@if (shown()) {
    <div class="instead" data-instead>Nodes are changed on the canvas.</div>
  }`,
  styles: `
    .instead {
      padding: var(--h-space-4);
      color: var(--h-text-muted-color);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MindMapInspector {
  private readonly selection = inject(Selection);
  private readonly docked = inject(DOCKED_INSPECTOR, { optional: true });
  protected readonly shown = computed(() => !!this.docked && this.selection.ids().length > 0);
}
