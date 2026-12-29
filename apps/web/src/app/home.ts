import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Shell } from '@gravionlabs/cartouche-editor';
import { RightPanelState } from './right-panel-state';

/** The start page: the editor, with no document open. */
@Component({
  selector: 'app-home',
  imports: [Shell],
  template:
    '<cx-shell icon="icon.svg" name="Cartouche" [dockedInspector]="panel.docked()" [dockedSource]="panel.docked()" />',
  styles: ':host { display: block; height: 100%; }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {
  protected readonly panel = inject(RightPanelState);
}
