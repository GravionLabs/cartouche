import { ChangeDetectionStrategy, Component } from '@angular/core';
import { Canvas } from '@gravionlabs/cartouche-editor';

/** The start page: an empty canvas. */
@Component({
  selector: 'app-home',
  imports: [Canvas],
  template: '<cx-canvas />',
  styles: ':host { display: block; height: 100%; }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {}
