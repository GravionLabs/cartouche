import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  type Signal,
  untracked,
} from '@angular/core';
import { DocumentRegistry, DraftStore } from '@gravionlabs/cartouche-editor';
import { HxMessageService, HxToast } from '@gravionlabs/helix-ui';

/** How long a toast stays, in milliseconds: the time to read it. */
export const NOTICE_SHOWN = 8000;

/** What one toast says, and what it means that it is gone. */
interface Note {
  readonly text: string;
  dismiss(): void;
}

/**
 * What needs no answer, as toasts: the notice of the document shown, and that drafts were reopened.
 * A toast goes with its close button, or after {@link NOTICE_SHOWN} unless the pointer or the focus
 * is on a toast then. Errors and questions are not its part.
 *
 * It keeps the time itself: the timer of Helix runs again when the pointer leaves a toast that still
 * has the focus.
 */
@Component({
  selector: 'app-notice-toasts',
  imports: [HxToast],
  template: '<hx-toast position="bottom-right" />',
  // Above the status bar, and below the banners for errors, which are answered first.
  styles: `
    :host ::ng-deep .hx-toast {
      z-index: 999;
      bottom: 3rem;
    }
    :host ::ng-deep .hx-toast-detail {
      max-height: 30vh;
      overflow-y: auto;
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NoticeToasts {
  private readonly messages = inject(HxMessageService);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  /** The toasts that are showing, by their id. */
  private readonly shown = new Map<number, Note>();

  constructor() {
    const active = inject(DocumentRegistry).active;
    const drafts = inject(DraftStore);

    const store = computed(() => active()?.store);
    const text = computed(() => store()?.notice() ?? null);
    this.show(
      computed(() => {
        const of = store();
        const notice = text();
        if (!of || !notice) return null;
        return {
          text: notice,
          // Not a notice that has taken its place meanwhile.
          dismiss: () => {
            if (of.notice() === notice) of.setNotice(null);
          },
        };
      }),
    );
    this.show(
      computed(() => {
        const count = drafts.reopened();
        if (!count) return null;
        const reopened = count === 1 ? 'diagram was' : 'diagrams were';
        return {
          text: `${count} unsaved ${reopened} reopened`,
          dismiss: () => drafts.dismissReopened(),
        };
      }),
    );

    // Gone from the service while still wanted here: closed, or its time is over.
    effect(() => {
      const there = new Set(this.messages.messages().map((message) => message.id));
      untracked(() => {
        for (const [id, note] of this.shown) {
          if (there.has(id)) continue;
          this.shown.delete(id);
          note.dismiss();
        }
      });
    });
  }

  /** Keeps one toast for what `note` says, as long as it says it. */
  private show(note: Signal<Note | null>): void {
    effect((onCleanup) => {
      const value = note();
      if (!value) return;
      const id = untracked(() =>
        this.messages.add({ severity: 'info', detail: value.text, sticky: true }),
      );
      this.shown.set(id, value);
      let timer: ReturnType<typeof setTimeout>;
      const wait = () => {
        timer = setTimeout(() => (this.held() ? wait() : this.messages.remove(id)), NOTICE_SHOWN);
      };
      wait();
      onCleanup(() => {
        clearTimeout(timer);
        // First, so that taking it away here does not count as closing it.
        this.shown.delete(id);
        untracked(() => this.messages.remove(id));
      });
    });
  }

  private held(): boolean {
    const toasts = [...this.element.nativeElement.querySelectorAll('.hx-toast-item')];
    return toasts.some((toast) => toast.matches(':hover, :focus-within'));
  }
}
