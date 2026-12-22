import { computed, inject, Injectable } from '@angular/core';
// The severities alone, as in `document-store.ts`.
import { type Finding, SEVERITIES, type Severity } from '@gravionlabs/cartouche-format/finding';
import { DocumentStore } from './document-store';

const WORDS: Record<Severity, readonly [string, string]> = {
  error: ['error', 'errors'],
  warning: ['warning', 'warnings'],
  info: ['hint', 'hints'],
};

/** What the findings on one element come to. */
export interface ElementMark {
  /** The worst of them. */
  readonly severity: Severity;
  readonly summary: string;
}

/** `2 errors, 1 hint`; empty without findings. */
export function summaryOf(findings: readonly Finding[]): string {
  return SEVERITIES.flatMap((severity) => {
    const n = findings.filter((finding) => finding.severity === severity).length;
    return n ? [`${n} ${WORDS[severity][n === 1 ? 0 : 1]}`] : [];
  }).join(', ');
}

/** What the kind has to say about the model of one document. Each document has its own. */
@Injectable()
export class DocumentFindings {
  private readonly store = inject(DocumentStore);

  /** From the worst to the mildest, otherwise in the order of the kind. */
  readonly all = computed<readonly Finding[]>(() =>
    [...this.store.kind.validate(this.store.model())].sort(
      (a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity),
    ),
  );

  /** By element id; only elements with findings are in it. */
  readonly marks = computed<ReadonlyMap<string, ElementMark>>(() => {
    const byElement = new Map<string, Finding[]>();
    for (const finding of this.all()) {
      if (finding.elementId === undefined) continue;
      const of = byElement.get(finding.elementId);
      if (of) of.push(finding);
      else byElement.set(finding.elementId, [finding]);
    }
    return new Map(
      [...byElement].map(([id, of]) => [id, { severity: of[0]!.severity, summary: summaryOf(of) }]),
    );
  });
}
