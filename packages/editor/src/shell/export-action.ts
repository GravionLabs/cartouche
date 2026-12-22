import { ChangeDetectionStrategy, Component, computed, inject, inputBinding } from '@angular/core';
import { HxButton } from '@gravionlabs/helix-ui';
import { DocumentRegistry } from '../documents/document-registry';
import { Icon } from './icon';
import { LazyPart } from './lazy-part';
import { EXPORT_MENU } from './menu-loaders';

/**
 * "Export" of the header of a program, after the file actions: the export menu of the active
 * document, a chunk of its own, and without a document a disabled button.
 */
@Component({
  selector: 'cx-export-action',
  imports: [HxButton, Icon, LazyPart],
  template: `
    @for (document of shown(); track document.id) {
      <cx-lazy [load]="menu" [bindings]="bindings" message="The export menu could not be loaded." />
    } @empty {
      <button
        hx-button
        type="button"
        variant="text"
        severity="secondary"
        data-action="export"
        title="Export"
        disabled
      >
        <cx-icon name="download" />
        <span class="cx-label">Export</span>
        <cx-icon class="arrow" name="menuArrow" />
      </button>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex: none;
    }
    .arrow {
      margin-inline-start: -4px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExportAction {
  private readonly registry = inject(DocumentRegistry);

  /** The active document as a list, so that another document gets another menu. */
  protected readonly shown = computed(() => {
    const active = this.registry.active();
    return active ? [active] : [];
  });
  protected readonly menu = inject(EXPORT_MENU);
  protected readonly bindings = [inputBinding('document', () => this.shown()[0])];
}
