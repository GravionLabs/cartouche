import { Injectable, signal } from '@angular/core';
import {
  type ClipboardContent,
  type Host,
  type HostAbility,
  type HostExtensionToken,
  HostUnsupportedError,
  type Question,
} from '@gravionlabs/cartouche-editor';

interface Asked {
  readonly question: Question;
  readonly answer: (id: string | null) => void;
}

/**
 * The host of the web app, so far without files: it asks the user questions and copies text. It
 * offers no ability, so every file action is refused.
 */
@Injectable({ providedIn: 'root' })
export class WebHost implements Host {
  readonly abilities: ReadonlySet<HostAbility> = new Set();

  private readonly queue = signal<readonly Asked[]>([]);
  /** The question to show now. */
  readonly asked = () => this.queue()[0]?.question ?? null;

  confirm(question: Question): Promise<string | null> {
    return new Promise((answer) => this.queue.update((queue) => [...queue, { question, answer }]));
  }

  /** Answers the question shown; `null` cancels it. */
  answer(id: string | null): void {
    const [first, ...rest] = this.queue();
    if (!first) return;
    this.queue.set(rest);
    first.answer(id);
  }

  async copy({ text, image }: ClipboardContent): Promise<void> {
    if (image) throw new HostUnsupportedError('clipboard-image');
    if (text !== undefined) await navigator.clipboard.writeText(text);
  }

  open(): never {
    throw new HostUnsupportedError('files');
  }

  saveAs(): never {
    throw new HostUnsupportedError('files');
  }

  exportFiles(): never {
    throw new HostUnsupportedError('files');
  }

  save(): never {
    throw new HostUnsupportedError('save-in-place');
  }

  watch(): never {
    throw new HostUnsupportedError('watch');
  }

  onOpenRequest(): never {
    throw new HostUnsupportedError('open-requests');
  }

  recentFiles(): never {
    throw new HostUnsupportedError('recent-files');
  }

  openRecent(): never {
    throw new HostUnsupportedError('recent-files');
  }

  setCommands(): never {
    throw new HostUnsupportedError('native-menu');
  }

  extension<X>(_token: HostExtensionToken<X>): X | undefined {
    return undefined;
  }
}
