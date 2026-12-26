import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { NodeColor } from '@gravionlabs/cartouche-format';
import { ColorSwatches } from './color-swatches';
import type { CommonValue } from './common-value';
import { InspectorSection } from './inspector-section';

/**
 * The color of several selected elements, to set it for all of them at once. Nothing is shown where
 * the selection has no element with a color.
 */
@Component({
  selector: 'cx-several-color-section',
  imports: [ColorSwatches, InspectorSection],
  template: `
    @if (color(); as common) {
      <cx-inspector-section title="Details">
        <div class="field">
          <span>Color{{ common.mixed ? ': Mixed' : '' }}</span>
          <cx-color-swatches
            [value]="common.value"
            [mixed]="common.mixed"
            (chosen)="chosen.emit($event)"
          />
        </div>
      </cx-inspector-section>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SeveralColorSection {
  readonly color = input.required<CommonValue<NodeColor> | undefined>();
  readonly chosen = output<NodeColor | undefined>();
}
