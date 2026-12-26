import {
  type MindMap,
  type MindMapNode,
  mindMapKind,
  renderMindMapMarkdown,
} from '@gravionlabs/cartouche-mindmap';
import { describe, expect, it } from 'vitest';

const node = (text: string, ...children: MindMapNode[]): MindMapNode => ({
  id: text,
  text,
  children,
});

const mindMap = (root: MindMapNode): MindMap => ({ ...mindMapKind.create('A'), root });

const sample: MindMap = {
  ...mindMap(
    node('Launch', node('Marketing', node('Website'), node('Announcement')), node('Support')),
  ),
  name: 'Product launch',
  description: 'What is left to do.\n# Not a heading',
};

describe('renderMindMapMarkdown', () => {
  it('writes the name, the description and the tree as a nested list', () => {
    expect(renderMindMapMarkdown(sample)).toBe(`# Product launch

What is left to do.
\\# Not a heading

- Launch
  - Marketing
    - Website
    - Announcement
  - Support
`);
  });

  it('writes a new mind map without a description', () => {
    expect(renderMindMapMarkdown(mindMapKind.create('New'))).toBe('# New\n\n- New\n');
  });

  it('keeps a text of several lines as one item', () => {
    expect(renderMindMapMarkdown(mindMap(node('one\n- two\r\n\n# three')))).toBe(
      '# A\n\n- one - two \\# three\n',
    );
  });

  it.each([
    ['- item', '\\- item'],
    ['+ item', '\\+ item'],
    ['===', '\\==='],
    ['---', '\\---'],
    ['1. item', '1\\. item'],
    ['2) item', '2\\) item'],
    ['# heading', '\\# heading'],
    ['> quote', '\\> quote'],
    ['```', '\\`\\`\\`'],
    ['[ ] task', '\\[ \\] task'],
    ['<br>', '\\<br\\>'],
    ['    code', 'code'],
    [' ', '&#160;'],
    ['\n', '&#160;'],
  ])('writes the text %j so that it stays the text of its item', (value, escaped) => {
    expect(renderMindMapMarkdown(mindMap(node('R', node(value))))).toBe(
      `# A\n\n- R\n  - ${escaped}\n`,
    );
  });

  it('is the content of the Markdown exporter', async () => {
    const exporter = mindMapKind.exporters.find((e) => e.id === 'markdown');
    expect(await exporter?.export(sample, { baseName: 'launch' })).toEqual([
      { name: 'launch.md', mediaType: 'text/markdown', content: renderMindMapMarkdown(sample) },
    ]);
  });
});
