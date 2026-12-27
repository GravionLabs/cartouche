// The shell with the actions on the document that a program puts into its header, for the specs.

import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { DocumentRegistry } from '../documents/document-registry';
import { ExportAction } from './export-action';
import { Shell } from './shell';
import { ViewActions } from './view-actions';

@Component({
  selector: 'cx-testing-program',
  imports: [ExportAction, Shell, ViewActions],
  template: `
    <div class="cx-compact">
      <cx-export-action />
      <cx-view-actions [document]="active()" />
    </div>
    <cx-shell [icon]="icon()" [name]="name()" />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestingProgram {
  readonly icon = input<string>();
  readonly name = input<string>();
  protected readonly active = inject(DocumentRegistry).active;
}
