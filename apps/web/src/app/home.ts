import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Shell } from '@gravionlabs/cartouche-editor';
import { InspectorState } from './inspector-state';

/** The start page: the editor, with no document open. */
@Component({
  selector: 'app-home',
  imports: [Shell],
  template: '<cx-shell icon="icon.svg" name="Cartouche" [dockedInspector]="inspector.docked()" />',
  styles: ':host { display: block; height: 100%; }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {
  protected readonly inspector = inject(InspectorState);
}
