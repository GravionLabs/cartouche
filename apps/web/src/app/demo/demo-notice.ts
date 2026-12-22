// Follows Ariadne (https://github.com/GravionLabs/ariadne): apps/web/src/app/demo-notice.ts and .html
// at commit 58d8016.

import { ChangeDetectionStrategy, Component, DOCUMENT, inject, signal } from '@angular/core';
import { Icon } from '@gravionlabs/cartouche-editor';
import { HxButton } from '@gravionlabs/helix-ui';

export const DEMO_NOTICE_KEY = 'cartouche-demo-notice-dismissed';

/**
 * Says that diagrams stay in this browser, until it is closed, which is remembered if the browser
 * lets the page keep it. The guide is beside the app on the site.
 */
@Component({
  selector: 'app-demo-notice',
  imports: [HxButton, Icon],
  template: `
    @if (visible()) {
      <div class="notice" role="status">
        <span>
          This is a demo. Your diagrams stay in this browser: nothing is uploaded. Save to keep a
          file on your computer. <a href="../guide/">Read the guide</a>.
        </span>
        <button
          hx-button
          type="button"
          variant="text"
          severity="secondary"
          iconOnly
          aria-label="Close the demo notice"
          (click)="close()"
        >
          <cx-icon name="close" />
        </button>
      </div>
    }
  `,
  styles: `
    .notice {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--h-space-3);
      margin: var(--h-space-2);
      padding: var(--h-space-1) var(--h-space-2) var(--h-space-1) var(--h-space-3);
      background: var(--h-surface-card);
      border: 1px solid var(--h-content-border-color);
      border-radius: var(--h-content-border-radius);
      box-shadow: var(--h-overlay-popover-shadow);
    }
    a {
      color: inherit;
    }
    button {
      flex: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DemoNotice {
  private readonly view = inject(DOCUMENT).defaultView;
  protected readonly visible = signal(!this.closedBefore());

  protected close(): void {
    this.visible.set(false);
    try {
      this.view?.localStorage.setItem(DEMO_NOTICE_KEY, '1');
    } catch {
      // Not remembered: it shows again next time.
    }
  }

  private closedBefore(): boolean {
    try {
      return this.view?.localStorage.getItem(DEMO_NOTICE_KEY) === '1';
    } catch {
      return false;
    }
  }
}
