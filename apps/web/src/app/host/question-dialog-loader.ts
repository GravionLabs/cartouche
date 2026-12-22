import { InjectionToken, type Type } from '@angular/core';

/** Loads the dialog for questions; a token, so that a test can let it fail. */
export const QUESTION_DIALOG = new InjectionToken<() => Promise<Type<unknown>>>('QuestionDialog', {
  providedIn: 'root',
  factory: () => () => import('./question-dialog').then((m) => m.QuestionDialog),
});
