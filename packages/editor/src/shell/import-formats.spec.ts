import type { ImportFormat } from '../documents/editor-kind';
import { boxEditor } from '../documents/testing-kind';
import { importFormats } from './import-formats';

describe('importFormats', () => {
  const reading = (...imports: ImportFormat[]) => ({ ...boxEditor, imports });

  it('joins the formats of the kinds by their label, in alphabetical order', () => {
    const formats = importFormats([
      reading({ label: 'SQL', patterns: ['*.sql'] }, { label: 'Mermaid', patterns: ['*.mmd'] }),
      reading(
        { label: 'Mermaid', patterns: ['*.mmd', '*.mermaid'] },
        { label: 'DBML', patterns: ['*.dbml'] },
        { label: 'Docker Compose', patterns: ['*compose.yaml'] },
      ),
      reading({ label: 'C#', patterns: ['*.cs'] }),
    ]);

    expect(formats).toEqual([
      { label: 'C#', patterns: ['*.cs'] },
      { label: 'DBML', patterns: ['*.dbml'] },
      { label: 'Docker Compose', patterns: ['*compose.yaml'] },
      { label: 'Mermaid', patterns: ['*.mmd', '*.mermaid'] },
      { label: 'SQL', patterns: ['*.sql'] },
    ]);
  });

  it('is empty when no kind reads a foreign file', () => {
    expect(importFormats([boxEditor, reading()])).toEqual([]);
    expect(importFormats([])).toEqual([]);
  });
});
