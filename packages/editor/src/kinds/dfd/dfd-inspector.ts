import { ChangeDetectionStrategy, Component } from '@angular/core';

/** The inspector of data flow diagrams, which has no fields: names are typed on the canvas. */
@Component({
  selector: 'cx-dfd-inspector',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DfdInspector {}
