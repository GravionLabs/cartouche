import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { HxButton } from '@gravionlabs/helix-ui';
import type { ImportFormat } from '../documents/editor-kind';
import { DocumentFiles } from './document-files';
import { Icon } from './icon';
import { endings } from './import-formats';
import { MenuButton } from './menu-button';

/** "Import…": a menu with one entry per format of other tools, which picks files of that format. */
@Component({
  selector: 'cx-import-menu',
  imports: [HxButton, Icon],
  template: `
    <button
      #toggle
      hx-button
      type="button"
      variant="text"
      severity="secondary"
      data-file="import"
      title="Import"
      aria-haspopup="menu"
      [attr.aria-expanded]="open()"
      (click)="open() ? close() : show()"
    >
      <cx-icon name="import" />
      <span class="cx-label">Import…</span>
      <cx-icon class="arrow" name="menuArrow" />
    </button>
    @if (open()) {
      <div class="panel" role="menu" aria-label="Import">
        @for (format of formats(); track format.label) {
          <button type="button" role="menuitem" class="item" (click)="choose(format)">
            <span class="name">{{ format.label }}</span>&ngsp;
            <small>{{ endings(format) }}</small>
          </button>
        }
      </div>
    }
  `,
  styleUrls: ['./menu-item.css', './import-menu.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImportMenu extends MenuButton {
  readonly formats = input.required<readonly ImportFormat[]>();

  private readonly files = inject(DocumentFiles);
  protected readonly endings = endings;

  /** Within the click: a browser opens its file dialog only there. */
  protected choose(format: ImportFormat): void {
    this.done();
    void this.files.importFiles(format);
  }
}
