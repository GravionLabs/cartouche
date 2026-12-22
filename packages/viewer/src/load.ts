// Copied and adapted from Ariadne (https://github.com/GravionLabs/ariadne):
// packages/viewer/src/read-saga.ts at commit 58d8016414153d1d95d87b334252690f5e75b6d6.

import {
  DiagramFormatError,
  openDocument,
  type OpenedDocument,
} from '@gravionlabs/cartouche-format';
import { kindRegistry } from './kinds';

/** Why nothing is shown: the file could not be loaded, read or drawn. */
export interface ViewerError {
  readonly reason: 'load' | 'read' | 'draw';
  /** Short, in English, and safe to show as text. */
  readonly message: string;
  /** The HTTP status of a `load` error that got an answer. */
  readonly status?: number;
}

export class ViewerFailure extends Error {
  constructor(readonly detail: ViewerError) {
    super(detail.message);
  }
}

const MAX_MESSAGE = 200;

const short = (message: string): string => {
  const line = message.split('\n')[0]!;
  return line.length > MAX_MESSAGE ? `${line.slice(0, MAX_MESSAGE)}…` : line;
};

/** @throws ViewerFailure */
export function read(text: string): OpenedDocument {
  try {
    return openDocument(text, kindRegistry);
  } catch (error) {
    const why = error instanceof DiagramFormatError ? ` ${short(error.message)}` : '';
    throw new ViewerFailure({ reason: 'read', message: `The diagram could not be read.${why}` });
  }
}

/** The failure for why a file was not loaded: a `status` number of the reason is its HTTP status. */
export function loadFailure(reason: unknown): ViewerFailure {
  if (reason instanceof ViewerFailure) return reason;
  const given = (reason as { status?: unknown } | null | undefined)?.status;
  // 0 is what an HTTP client says when there was no answer at all.
  const status = typeof given === 'number' && given > 0 ? given : undefined;
  return new ViewerFailure({
    reason: 'load',
    message: `The diagram could not be loaded${status ? ` (HTTP ${status})` : ''}.`,
    status,
  });
}

/** @throws an error with the HTTP status of the answer, if there was one */
export async function fetchText(url: string, signal: AbortSignal): Promise<string> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw loadFailure(response);
  return await response.text();
}
