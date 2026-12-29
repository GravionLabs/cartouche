// The samples of flowcharts, from `samples/` at the top of the repository. Name and description repeat
// those of the file; `samples.spec.ts` compares them. Each text is a chunk of its own.
import type { DiagramSample } from '../../documents/editor-kind';
import { pictureIn } from '../sample-picture';

const pictures = () => import('./pictures.json');

export const FLOWCHART_SAMPLES: readonly DiagramSample[] = [
  {
    id: 'bug-triage',
    picture: pictureIn(pictures, 'bug-triage'),
    name: 'Bug triage',
    description: 'What happens to a new bug report until it is planned or closed.',
    load: () =>
      import('../../../../../samples/bug-triage.flow.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
  {
    id: 'expense-claim',
    picture: pictureIn(pictures, 'expense-claim'),
    name: 'Expense claim',
    description: 'How an expense claim goes from an employee to the payment.',
    load: () =>
      import('../../../../../samples/expense-claim.flow.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
];
