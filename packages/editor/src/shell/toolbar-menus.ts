import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { OpenDocument } from '../documents/document-registry';
import { GridMenu } from './grid-menu';
import { LayoutMenu } from './layout-menu';
import { ProblemsMenu } from './problems-menu';

/** The menus inside the toolbar, one chunk: layout (for a kind that has it), grid and problems. */
@Component({
  selector: 'cx-toolbar-menus',
  imports: [GridMenu, LayoutMenu, ProblemsMenu],
  template: `
    @if (document().layout; as layout) {
      <cx-layout-menu [layout]="layout" [document]="document()" />
    }
    <cx-grid-menu />
    <cx-problems-menu [document]="document()" />
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToolbarMenus {
  readonly document = input.required<OpenDocument>();
}
