import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ErrorBanner, SessionEditor } from '@gravionlabs/cartouche-editor';

@Component({
  selector: 'cxv-root',
  imports: [ErrorBanner, SessionEditor],
  template: `
    <!-- First, so that it is rendered before what may fail. -->
    <cx-error-banner />
    <cx-session-editor />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {}
