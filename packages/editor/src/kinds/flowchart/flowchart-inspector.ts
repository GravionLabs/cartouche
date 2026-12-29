import { ChangeDetectionStrategy, Component } from '@angular/core';

/** The inspector of flowcharts, which has no fields: texts are typed on the canvas. */
@Component({
  selector: 'cx-flowchart-inspector',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FlowchartInspector {}
