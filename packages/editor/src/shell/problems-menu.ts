// Adapted from Ariadne (https://github.com/GravionLabs/ariadne):
// apps/web/src/app/editor/problems-menu.ts at commit 58d8016414153d1d95d87b334252690f5e75b6d6.

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { type Finding, SEVERITIES } from '@gravionlabs/cartouche-format/finding';
import { HxButton, HxTooltip } from '@gravionlabs/helix-ui';
import { CanvasControls } from '../canvas/canvas-controls';
import type { OpenDocument } from '../documents/document-registry';
import { DocumentFindings, summaryOf } from '../documents/findings';
import { Selection } from '../documents/view-state';
import { Icon } from './icon';

/**
 * The "Problems" button of the toolbar: how many findings the document has of each severity; it
 * opens their list, and choosing one selects the element and brings it into view.
 */
@Component({
  selector: 'cx-problems-menu',
  imports: [HxButton, HxTooltip, Icon],
  host: {
    '(keydown.escape)': 'closeByKey($event)',
    '(document:pointerdown)': 'closeOutside($event)',
  },
  template: `
    <button
      #toggle
      hx-button
      type="button"
      variant="text"
      severity="secondary"
      class="tool"
      data-action="problems"
      aria-haspopup="dialog"
      [attr.aria-expanded]="open()"
      [attr.aria-label]="'Problems: ' + summary()"
      [hx-tooltip]="'Problems: ' + summary()"
      hxTooltipPosition="top"
      (click)="open.set(!open())"
    >
      <cx-icon [name]="counts().length ? 'problems' : 'ok'" />
      @for (count of counts(); track count.severity) {
        <span class="count" [attr.data-severity]="count.severity">{{ count.n }}</span>
      }
    </button>
    @if (open()) {
      <section class="panel" role="dialog" aria-label="Problems">
        <header>{{ summary() }}</header>
        @if (findings().length === 0) {
          <p>Nothing to point out.</p>
        } @else {
          <ul>
            @for (finding of findings(); track $index) {
              <li>
                <button
                  type="button"
                  class="finding"
                  [attr.data-severity]="finding.severity"
                  [disabled]="!finding.elementId"
                  (click)="pick(finding)"
                >
                  <span class="severity">{{ finding.severity }}</span>
                  {{ finding.message }}
                </button>
              </li>
            }
          </ul>
        }
      </section>
    }
  `,
  styleUrls: ['./tool-button.css', './problems-menu.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProblemsMenu {
  readonly document = input.required<OpenDocument>();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly toggle = viewChild.required<unknown, ElementRef<HTMLButtonElement>>('toggle', {
    read: ElementRef,
  });

  protected readonly open = signal(false);
  protected readonly findings = computed(() =>
    this.document().injector.get(DocumentFindings).all(),
  );
  protected readonly counts = computed(() =>
    SEVERITIES.map((severity) => ({
      severity,
      n: this.findings().filter((finding) => finding.severity === severity).length,
    })).filter(({ n }) => n > 0),
  );
  protected readonly summary = computed(() => summaryOf(this.findings()) || 'No problems');

  protected pick({ elementId }: Finding): void {
    if (elementId === undefined) return;
    const { injector } = this.document();
    injector.get(Selection).set([elementId]);
    // Also for one that was selected already and is out of view since.
    injector.get(CanvasControls).canvas()?.revealElement(elementId);
    this.open.set(false);
    this.toggle().nativeElement.focus();
  }

  protected closeByKey(event: Event): void {
    if (!this.open()) return;
    event.preventDefault();
    this.open.set(false);
    this.toggle().nativeElement.focus();
  }

  protected closeOutside(event: Event): void {
    if (!this.element.nativeElement.contains(event.target as Node)) this.open.set(false);
  }
}
