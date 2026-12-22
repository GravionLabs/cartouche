import { ChangeDetectionStrategy, Component } from '@angular/core';
import { Shell } from '@gravionlabs/cartouche-editor';

/** The start page: the editor, with no document open. */
@Component({
  selector: 'app-home',
  imports: [Shell],
  template: '<cx-shell icon="icon.svg" />',
  styles: ':host { display: block; height: 100%; }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {}
