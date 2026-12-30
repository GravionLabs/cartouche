import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { HxButton, HxTooltip } from '@gravionlabs/helix-ui';
import { Icon, type IconName } from './icon';
import { MenuButton } from './menu-button';

/**
 * A button of the toolbar with a menu above it. The items are put inside, as buttons with the role
 * `menuitem`, `menuitemradio` or `menuitemcheckbox`. Arrows move between them; Escape, a press
 * elsewhere and leaving with Tab close it.
 */
@Component({
  selector: 'cx-toolbar-menu',
  imports: [HxButton, HxTooltip, Icon],
  template: `
    <button
      #toggle
      hx-button
      type="button"
      variant="text"
      severity="secondary"
      iconOnly
      class="tool"
      aria-haspopup="menu"
      [attr.data-action]="action()"
      [attr.data-on]="on() ? '' : null"
      [attr.aria-expanded]="open()"
      [attr.aria-label]="summary()"
      [hx-tooltip]="summary()"
      hxTooltipPosition="top"
      (click)="open() ? close() : show()"
    >
      <cx-icon [name]="icon()" />
    </button>
    @if (open()) {
      <div class="panel" role="menu" [attr.aria-label]="label()">
        <ng-content />
      </div>
    }
  `,
  styleUrls: ['./tool-button.css', './toolbar-menu.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToolbarMenu extends MenuButton {
  /** The name of the menu. */
  readonly label = input.required<string>();
  /** The name of the button, also shown in its tooltip. */
  readonly summary = input.required<string>();
  readonly icon = input.required<IconName>();
  readonly action = input.required<string>();
  /** The setting behind the menu is on; `summary` has to say so. */
  readonly on = input(false);
}
