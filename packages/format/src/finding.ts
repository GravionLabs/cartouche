// Copied and adapted from Ariadne (https://github.com/GravionLabs/ariadne):
// packages/core/src/validation.ts at commit 58d8016414153d1d95d87b334252690f5e75b6d6.

export type Severity = 'error' | 'warning' | 'info';

/** From the worst to the mildest. */
export const SEVERITIES: readonly Severity[] = ['error', 'warning', 'info'];

/** Something a check has to say about a diagram that could be read. */
export interface Finding<Code extends string = string> {
  readonly severity: Severity;
  /** Stable per rule, so findings can be filtered, documented and tested. */
  readonly code: Code;
  readonly message: string;
  /** The element the finding is about; absent for the diagram as a whole. */
  readonly elementId?: string;
}
