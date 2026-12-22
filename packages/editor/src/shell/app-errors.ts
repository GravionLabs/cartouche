// Copied and adapted from Ariadne (https://github.com/GravionLabs/ariadne):
// apps/web/src/app/error-handler.ts at commit 58d8016414153d1d95d87b334252690f5e75b6d6.

import { type ErrorHandler, inject, Injectable, signal, untracked } from '@angular/core';

/** An unexpected error, as the banner shows it. */
export interface AppError {
  /** What went wrong, for people. */
  readonly message: string;
}

/** The last unexpected error, until the user closes it. */
@Injectable({ providedIn: 'root' })
export class AppErrors {
  private readonly state = signal<AppError | null>(null);
  readonly current = this.state.asReadonly();

  report(error: unknown): void {
    const message = messageOf(error);
    // An error may come while a template is read, where a signal must not be written; and one that
    // comes again with every rendering must not cause the next rendering.
    untracked(() => {
      if (this.state()?.message !== message) this.state.set({ message });
    });
  }

  dismiss(): void {
    this.state.set(null);
  }
}

/**
 * The `ErrorHandler` of a program: writes an error nobody handled to the console and reports it to
 * {@link AppErrors}, for the banner. Nothing leaves the program. With
 * `provideBrowserGlobalErrorListeners` it also gets what the browser reports.
 */
@Injectable()
export class AppErrorHandler implements ErrorHandler {
  private readonly errors = inject(AppErrors);

  handleError(error: unknown): void {
    console.error(error);
    // Browsers report this when a resize observer needs another frame; nothing is wrong.
    if (!messageOf(error).includes('ResizeObserver loop')) this.errors.report(error);
  }
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message || error.name;
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error) ?? String(error);
  } catch {
    return 'Unknown error';
  }
}
