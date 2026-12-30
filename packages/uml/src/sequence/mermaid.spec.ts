// @vitest-environment jsdom
// Mermaid sanitizes labels with DOMPurify, which needs a document.
import {
  parseSequenceDiagram,
  renderSequenceDiagramMermaid,
  type SequenceDiagram,
  sequenceDiagramKind,
} from '@gravionlabs/cartouche-uml';
import mermaid from 'mermaid';
import { describe, expect, it } from 'vitest';
import sample from '../../../../docs/examples/place-order.uml.yaml?raw';

const SPECIAL =
  'a "b" \'c\' <d> & #e; #quot; `f` \\g ~h~ *i* $j$ %% {k} (l) [m]: n | o __init__ a->>b @{x} +1, end';

/** What Mermaid reads from the text; it throws when its parser refuses it. */
async function read(text: string) {
  await mermaid.parse(text);
  const { db } = (await mermaid.mermaidAPI.getDiagramFromText(text)) as unknown as {
    db: {
      getAccTitle(): string;
      getAccDescription(): string;
      LINETYPE: Record<string, number>;
      getActors(): Map<string, { description: string; type: string }>;
      getMessages(): { from?: string; to?: string; message: unknown; type: number }[];
    };
  };
  // Mermaid keeps entity codes in a form of its own until it draws.
  const shown = (value: string) =>
    value.replace(/ﬂ°°(\d+)¶ß/g, (_, code: string) => String.fromCharCode(Number(code)));
  const types = new Map(Object.entries(db.LINETYPE).map(([name, type]) => [type, name]));
  return {
    title: shown(db.getAccTitle()),
    description: shown(db.getAccDescription()),
    participants: [...db.getActors()].map(([id, a]) => [id, shown(a.description), a.type]),
    statements: db
      .getMessages()
      .map(
        (m) =>
          [
            types.get(m.type),
            m.from,
            m.to,
            shown(typeof m.message === 'string' ? m.message : ''),
          ] as const,
      ),
  };
}

const count = (statements: readonly (readonly unknown[])[], type: string) =>
  statements.filter(([name]) => name === type).length;

describe('renderSequenceDiagramMermaid', () => {
  it('writes the sample so that Mermaid accepts it', async () => {
    const diagram = parseSequenceDiagram(sample);
    const text = renderSequenceDiagramMermaid(diagram);
    const { participants, statements } = await read(text);

    expect(participants).toHaveLength(diagram.participants.length);
    expect(participants.map(([, name, type]) => [name, type])).toEqual(
      expect.arrayContaining(diagram.participants.map(({ name, kind }) => [name, kind])),
    );
    expect(text).toContain('  actor p0 as Customer\n');
    expect(text).toContain('  participant p4@{ "type": "database" } as Orders\n');
    expect(text).toContain('  create participant p3@{ "type": "entity" } as Order\n  p2->>p3:');
    expect(text).toContain('  note over p0: The cart is already filled.\n  p0->>p1:');
    expect(text).toContain('  loop for each line\n');
    expect(text).toContain('  alt payment accepted\n');
    expect(text).toContain('    opt newsletter wanted\n      p2-)p1: subscribe#40;customer#41;\n');
    expect(text).toContain('  else payment refused\n    destroy p3\n    p2->>p3: discard\n');
    expect(text).toContain('  p2-->>p1: outcome\n  deactivate p2\n');
    expect(text).toContain('  p1-->>p0: confirmation or refusal\n  deactivate p1\n');
    expect(count(statements, 'NOTE')).toBe(2);
    expect(count(statements, 'ACTIVE_START')).toBe(2);
    expect(count(statements, 'ACTIVE_END')).toBe(2);
  });

  it('writes an empty diagram', async () => {
    const text = renderSequenceDiagramMermaid(sequenceDiagramKind.create('A'));
    expect(text).toBe('sequenceDiagram\n  accTitle: A\n  accDescr: An empty sequence diagram.\n');
    await read(text);
  });

  it('writes each kind of fragment, also with further branches and empty ones', async () => {
    const text = renderSequenceDiagramMermaid({
      ...two(),
      messages: (['alt', 'par', 'opt', 'loop', 'break'] as const).map((fragment) => ({
        fragment,
        messages: [],
        else: [{ label: 'other', messages: [] }],
      })),
    });
    expect(text).toContain('  alt\n  else other\n  end\n');
    expect(text).toContain('  par\n  and other\n  end\n');
    for (const kind of ['opt', 'loop', 'break']) {
      expect(text).toContain(`  ${kind}\n  end\n  ${kind} other\n  end\n`);
    }
    await read(text);
  });

  it('writes a critical with an option for each further branch', async () => {
    const text = renderSequenceDiagramMermaid({
      ...two(),
      messages: [
        {
          fragment: 'critical',
          label: 'connect',
          messages: [{ id: '1', from: 'a', to: 'b', kind: 'sync' }],
          else: [
            { label: 'timeout', messages: [{ id: '2', from: 'b', to: 'a', kind: 'reply' }] },
            { messages: [] },
          ],
        },
      ],
    });
    expect(text).toContain('  critical connect\n    p0->>p1:\n  option timeout\n');
    expect(text).toContain('  option\n  end\n');
    const { statements } = await read(text);
    expect(count(statements, 'CRITICAL_START')).toBe(1);
    expect(count(statements, 'CRITICAL_OPTION')).toBe(2);
    expect(count(statements, 'CRITICAL_END')).toBe(1);
  });

  it('ends each activation once, also when both branches reply or none does', async () => {
    const reply = (id: string) => ({ id, from: 'b', to: 'a', kind: 'reply' as const });
    const call = { from: 'a', to: 'b', kind: 'sync' as const, activate: true };
    const text = renderSequenceDiagramMermaid({
      ...two(),
      messages: [
        { id: '1', ...call },
        { fragment: 'alt', messages: [reply('2')], else: [{ messages: [reply('3')] }] },
        { id: '4', ...call },
        { id: '5', ...call },
      ],
    });
    const { statements } = await read(text);
    expect(count(statements, 'ACTIVE_START')).toBe(3);
    expect(count(statements, 'ACTIVE_END')).toBe(3);
    expect(text).toMatch(/activate p1\n {2}deactivate p1\n {2}deactivate p1\n$/);
  });

  it('writes what cannot be created or destroyed as an ordinary message', async () => {
    const text = renderSequenceDiagramMermaid({
      ...two(),
      messages: [
        { id: '1', from: 'a', to: 'a', kind: 'create' },
        { id: '2', from: 'a', to: 'b', kind: 'sync', activate: true },
        { id: '3', from: 'a', to: 'b', kind: 'create' },
        { id: '4', from: 'a', to: 'b', kind: 'destroy', activate: true },
        { id: '5', from: 'a', to: 'b', kind: 'destroy' },
        { id: '6', from: 'a', to: 'b', kind: 'sync' },
      ],
    });
    expect(text).not.toContain('create');
    expect(text.match(/destroy/g)).toHaveLength(1);
    expect(text).toContain('  deactivate p1\n  destroy p1\n  p0->>p1:\n');
    await read(text);
  });

  it('does not create a participant that has a note already', async () => {
    const text = renderSequenceDiagramMermaid({
      ...two(),
      messages: [{ id: '1', from: 'a', to: 'b', kind: 'create' }],
      notes: [{ on: ['b'], text: 'early' }],
    });
    expect(text).not.toContain('create');
    await read(text);
  });

  it('escapes special characters everywhere, and Mermaid shows them', async () => {
    const text = renderSequenceDiagramMermaid({
      ...two(),
      participants: [
        { id: 'a', name: SPECIAL, kind: 'actor' },
        { id: 'b', name: `${SPECIAL}\ndirection TB`, kind: 'database' },
      ],
      messages: [
        {
          fragment: 'alt',
          label: SPECIAL,
          messages: [{ id: 'm', from: 'a', to: 'b', text: SPECIAL, kind: 'sync' }],
          else: [{ label: SPECIAL, messages: [] }],
        },
      ],
      notes: [{ on: ['a'], after: 'm', text: SPECIAL }],
    });
    const { participants, statements } = await read(text);
    expect(participants).toEqual([
      ['p0', SPECIAL, 'actor'],
      ['p1', `${SPECIAL} direction TB`, 'database'],
    ]);
    expect(statements.map(([type, , , value]) => [type, value])).toEqual([
      ['ALT_START', SPECIAL],
      ['SOLID', SPECIAL],
      ['NOTE', SPECIAL],
      ['ALT_ELSE', SPECIAL],
      ['ALT_END', ''],
    ]);
  });

  it('leaves out what names an unknown participant, and keeps a note after an unknown message', async () => {
    const text = renderSequenceDiagramMermaid({
      ...two(),
      messages: [
        { id: '1', from: 'a', to: 'gone', kind: 'create', activate: true },
        { id: '2', from: 'gone', to: 'b', kind: 'destroy' },
      ],
      notes: [
        { on: ['gone'], text: 'lost' },
        { on: ['a'], after: '1', text: 'kept' },
        { on: ['b'], after: 'nothing', text: 'last' },
      ],
    });
    expect(text).toBe(
      'sequenceDiagram\n  accTitle: A\n  accDescr: 2 participants.\n  participant p0 as A\n  participant p1 as B\n' +
        '  note over p0: kept\n  note over p1: last\n',
    );
    await read(text);
  });

  it('gives Mermaid the name and the text alternative', async () => {
    const value = 'a: b; c #d; <e> direction LR style x:#f; %%{g}';
    const text = renderSequenceDiagramMermaid({
      ...sequenceDiagramKind.create(`${value}\nname`),
      description: `${value}\r\ndescription:`,
    });
    const { title, description } = await read(text);
    expect(title).toBe(`${value} name`);
    expect(description).toBe(`${value} description: An empty sequence diagram.`);
  });

  it('writes no title for a name of spaces', async () => {
    const text = renderSequenceDiagramMermaid(sequenceDiagramKind.create(' '));
    expect(text).not.toContain('accTitle');
    await read(text);
  });

  it('is the content of the Mermaid exporter', async () => {
    const diagram = parseSequenceDiagram(sample);
    const exporter = sequenceDiagramKind.exporters.find((e) => e.id === 'mermaid');
    expect(await exporter?.export(diagram, { baseName: 'order' })).toEqual([
      {
        name: 'order.mmd',
        mediaType: 'text/vnd.mermaid',
        content: renderSequenceDiagramMermaid(diagram),
      },
    ]);
  });
});

function two(): SequenceDiagram {
  return {
    ...sequenceDiagramKind.create('A'),
    participants: [
      { id: 'a', name: 'A', kind: 'participant' },
      { id: 'b', name: 'B', kind: 'participant' },
    ],
  };
}
