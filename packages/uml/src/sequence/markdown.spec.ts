import {
  parseSequenceDiagram,
  renderSequenceDiagramMarkdown,
  sequenceDiagramKind,
} from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';
import sample from '../../../../docs/examples/place-order.uml.yaml?raw';

const options = { baseName: 'order' };

describe('renderSequenceDiagramMarkdown', () => {
  it('writes a page with the picture, the messages and the notes', () => {
    const page = renderSequenceDiagramMarkdown(parseSequenceDiagram(sample), options);
    expect(page).toMatch(/^# Place order\n\nA customer places an order/);
    expect(page).toContain(
      '\n![Place order: 6 participants and 11 messages in 3 fragments.](order.svg)\n',
    );
    expect(page).toContain('| 1 | Customer | Web shop | submit order | sync, activates |  |');
    expect(page).toContain(
      '| 8 | PlaceOrder | Web shop | subscribe(customer) | async |' +
        ' alt: payment accepted › opt: newsletter wanted |',
    );
    expect(page).toContain(
      '| 9 | PlaceOrder | Order | discard | destroy | alt else: payment refused |',
    );
    expect(page).toContain('| Customer |  | The cart is already filled. |');
    expect(page).toContain('| Payment provider | 5 | An external service. |');
  });

  it('names the options of a critical', () => {
    const message = { from: 'a', to: 'a', kind: 'sync' } as const;
    const page = renderSequenceDiagramMarkdown(
      {
        ...sequenceDiagramKind.create('A'),
        messages: [
          {
            fragment: 'critical',
            label: 'connect',
            messages: [{ id: 'm', ...message }],
            else: [{ label: 'timeout', messages: [{ id: 'n', ...message }] }],
          },
        ],
      },
      options,
    );
    expect(page).toContain('| critical: connect |');
    expect(page).toContain('| critical option: timeout |');
  });

  it('says so when there is nothing to list', () => {
    expect(renderSequenceDiagramMarkdown(sequenceDiagramKind.create('A'), options)).toBe(
      '# A\n\n![A: An empty sequence diagram.](order.svg)\n\n## Messages\n\nNone.\n\n## Notes\n\nNone.\n',
    );
  });

  it('escapes special characters', () => {
    const name = 'a|b *c* <d> [e](f) #\ng';
    const escaped = 'a\\|b \\*c\\* \\<d\\> \\[e\\](f) \\# g';
    const page = renderSequenceDiagramMarkdown(
      {
        ...sequenceDiagramKind.create(name),
        description: '- not a list',
        participants: [{ id: 'a', name, kind: 'actor' }],
        messages: [
          {
            fragment: 'opt',
            label: name,
            messages: [{ id: 'm', from: 'a', to: 'a', text: name, kind: 'sync' }],
          },
        ],
        notes: [{ on: ['a'], text: name }],
      },
      { baseName: 'my order (v2)' },
    );
    expect(page).toContain(`# ${escaped}\n\n\\- not a list\n`);
    expect(page).toContain(
      `![${escaped}: 1 participant and 1 message in 1 fragment.](my%20order%20%28v2%29.svg)`,
    );
    expect(page).toContain(`| 1 | ${escaped} | ${escaped} | ${escaped} | sync | opt: ${escaped} |`);
    expect(page).toContain(`| ${escaped} |  | ${escaped} |`);
  });

  it('marks unknown participants and messages', () => {
    const page = renderSequenceDiagramMarkdown(
      {
        ...sequenceDiagramKind.create('A'),
        messages: [{ id: 'm', from: 'no_one', to: 'gone', kind: 'reply' }],
        notes: [{ on: ['gone'], after: 'lost', text: 'n' }],
      },
      options,
    );
    expect(page).toContain('| 1 | no\\_one (unknown) | gone (unknown) |  | reply |  |');
    expect(page).toContain('| gone (unknown) | lost (unknown) | n |');
  });

  it('is the content of the Markdown exporter, which writes no picture', async () => {
    const diagram = parseSequenceDiagram(sample);
    const exporter = sequenceDiagramKind.exporters.find((e) => e.id === 'markdown');
    expect(await exporter?.export(diagram, options)).toEqual([
      {
        name: 'order.md',
        mediaType: 'text/markdown',
        content: renderSequenceDiagramMarkdown(diagram, options),
      },
    ]);
  });
});

describe('renderSequenceDiagramMarkdown with notes and frames', () => {
  it('names a reference by its text and a message without one by its number', () => {
    const page = renderSequenceDiagramMarkdown(
      {
        ...sequenceDiagramKind.create('Shop'),
        numbered: true,
        participants: [{ id: 'a', name: 'A', kind: 'actor' }],
        groups: [{ id: 'g', name: 'Front', participants: ['a'] }],
        messages: [
          { id: 'r', ref: 'Login', over: ['a'] },
          { id: 'm', from: 'a', to: 'a', kind: 'sync' },
        ],
        annotations: [{ id: 'f', type: 'frame', around: ['r', 'm', 'g'] }],
      },
      { baseName: 'shop' },
    );

    expect(page).toContain('|  | Login, message 1, Front |');
  });
});
