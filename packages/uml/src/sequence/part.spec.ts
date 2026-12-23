import { describe, expect, it } from 'vitest';
import { sequenceDiagramKind } from './kind';
import { parseSequenceDiagram } from './parse';

const diagram = parseSequenceDiagram(`kind: sequence-diagram
version: 1
name: Sign in
description: All of signing in.
participants:
  - id: user
    name: User
    kind: participant
  - id: app
    name: App
    kind: participant
  - id: auth
    name: Auth
    kind: participant
  - id: log
    name: Log
    kind: participant
messages:
  - id: enter
    from: user
    to: app
    text: enter
    kind: sync
  - fragment: opt
    label: known
    messages:
      - id: check
        from: app
        to: auth
        text: check
        kind: sync
  - id: write
    from: app
    to: log
    text: write
    kind: sync
`);

const part = (ids: readonly string[]) => sequenceDiagramKind.part!(diagram, ids);
const names = (ids: readonly string[]) => part(ids)!.participants.map(({ id }) => id);

describe('the part of a sequence diagram', () => {
  it('keeps the selected messages with the participants that take part', () => {
    expect(names(['enter'])).toEqual(['user', 'app']);
    expect(part(['enter'])!.messages).toEqual([diagram.messages[0]]);
  });

  it('keeps a selected fragment with what it holds', () => {
    expect(names(['@messages[1]'])).toEqual(['app', 'auth']);
    expect(part(['@messages[1]'])!.messages).toEqual([diagram.messages[1]]);
  });

  it('is nothing without a selection', () => {
    expect(part([])).toBeUndefined();
  });

  it('is as large as its content, with a text alternative of its own', () => {
    const text = sequenceDiagramKind.serialize(diagram);
    const width = (svg: string) => Number(/ width="([\d.]+)"/.exec(svg)![1]);

    const svg = sequenceDiagramKind.svg(part(['enter'])!, {});

    expect(svg).toContain('2 participants and 1 message');
    expect(svg).not.toContain('All of signing in.');
    expect(width(svg)).toBeLessThan(width(sequenceDiagramKind.svg(diagram, {})));
    expect(sequenceDiagramKind.serialize(diagram)).toBe(text);
  });
});
