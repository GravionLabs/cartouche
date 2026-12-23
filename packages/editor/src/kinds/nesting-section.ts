import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { InspectorSection } from '../inspector/inspector-section';
import type { ParentChoice } from './nested-changes';

/**
 * The field `Inside` of the inspector for several selected elements: where to put them, and the
 * button that does it. Nothing is shown where there is nothing to choose.
 */
@Component({
  selector: 'cx-nesting-section',
  imports: [InspectorSection],
  template: `
    @let into = choice();
    @if (into.shown) {
      <cx-inspector-section title="Nesting">
        <label class="field">
          <span>Inside</span>
          <select #parent name="parent">
            @if (into.current === undefined) {
              <option value="" disabled selected>{{ mixed() }}</option>
            }
            <option value="" [selected]="into.current === ''">{{ none() }}</option>
            @for (option of into.parents; track option.id) {
              <option [value]="option.id" [selected]="into.current === option.id">
                {{ option.label }}
              </option>
            }
          </select>
        </label>
        <button
          type="button"
          class="ghost"
          data-action="move-into"
          (click)="chosen.emit(parent.value)"
        >
          Move
        </button>
      </cx-inspector-section>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NestingSection {
  readonly choice = input.required<ParentChoice>();
  /** What the option that puts them into none is called. */
  readonly none = input.required<string>();
  /** What is shown while they lie in different ones. */
  readonly mixed = input.required<string>();
  /** The id of the chosen parent, `''` for none. */
  readonly chosen = output<string>();
}
