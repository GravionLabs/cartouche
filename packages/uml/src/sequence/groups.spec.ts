// @vitest-environment jsdom
// Mermaid sanitizes labels with DOMPurify, which needs a document.
// Groups of participants, through every part of the kind.

import {
  addGroup,
  addParticipant,
  changeGroup,
  leaveGroup,
  removeGroup,
  copySequenceElements,
  cutSequenceElements,
  layoutSequenceDiagram,
  moveParticipant,
  orderParticipants,
  parseSequenceDiagram,
  pasteSequenceElements,
  readSequenceDiagramMermaid,
  removeParticipant,
  renderSequenceDiagramDiffSvg,
  renderSequenceDiagramMarkdown,
  renderSequenceDiagramMermaid,
  renderSequenceDiagramPlantUml,
  renderSequenceDiagramSvg,
  type SequenceDiagram,
  sequenceDiagramKind,
  serializeSequenceDiagram,
  validateSequenceDiagram,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import mermaid from 'mermaid';
import { describe, expect, it } from 'vitest';

/** The ids in a text of one letter each. */
const each = (ids: string) => ids.split('');

/** Participants `a`, `b`, … named `A`, `B`, …, a message from the first to the last, and groups. */
function file(ids: string, groups: string): string {
  const participants = each(ids).map(
    (id) => `  - id: ${id}\n    name: ${id.toUpperCase()}\n    kind: participant\n`,
  );
  return `kind: sequence-diagram
version: 1
name: Test
participants:
${participants.join('')}${groups && `groups:\n${groups}`}messages:
  - id: m
    from: ${ids[0]}
    to: ${ids.at(-1)}
    kind: sync
`;
}
const SHOP = `  - id: shop
    name: Shop
    color: teal
    participants:
      - b
      - c
`;
const FILE = file('abcd', SHOP);
const diagram = parseSequenceDiagram(FILE);
/** With groups named as their ids, `shop: bc` for a group of `b` and `c`. */
const grouped = (ids: string, groups: Record<string, string>) =>
  parseSequenceDiagram(
    file(
      ids,
      Object.entries(groups)
        .map(
          ([id, members]) =>
            `  - {id: ${id}, name: ${id}, participants: [${each(members).join(', ')}]}\n`,
        )
        .join(''),
    ),
  );
const order = ({ participants }: SequenceDiagram) => participants.map(({ id }) => id).join('');
/** The participants of each group by its id. */
const membersOf = ({ groups = [] }: SequenceDiagram) =>
  Object.fromEntries(groups.map(({ id, participants }) => [id, [...participants].sort().join('')]));
const findingsOf = (value: SequenceDiagram) =>
  validateSequenceDiagram(value).map(({ severity, code, elementId, path }) => [
    severity,
    code,
    elementId,
    path.join('.'),
  ]);

describe('groups in the file', () => {
  it('are read and written as they were', async () => {
    expect(diagram.groups).toEqual([
      { id: 'shop', name: 'Shop', color: 'teal', participants: ['b', 'c'] },
    ]);
    expect(serializeSequenceDiagram(diagram)).toBe(FILE);
    const exporter = sequenceDiagramKind.exporters.find(({ id }) => id === 'json')!;
    const [json] = await exporter.export(diagram, { baseName: 'x' });
    expect(parseSequenceDiagram(json!.content as string)).toEqual(diagram);
  });

  it('are absent without any, also for an empty list', () => {
    const plain = file('ab', '');
    expect(serializeSequenceDiagram(parseSequenceDiagram(plain))).toBe(plain);
    const empty = parseSequenceDiagram(plain.replace('messages:', 'groups: []\nmessages:'));
    expect(empty).not.toHaveProperty('groups');
  });

  it('share the ids of the document and are found by their path', () => {
    expect(() => grouped('ab', { a: 'b' })).toThrow('"a" is already the id of participants[0]');
    expect(() => grouped('ab', { m: 'b' })).toThrow('"m" is already the id of groups[0]');
    expect(sequenceDiagramKind.pathOf(diagram, 'shop')).toEqual(['groups', 0]);
    expect(sequenceDiagramKind.elementAt(diagram, ['groups', 0, 'participants', 1])).toBe('shop');
    expect(sequenceDiagramKind.carry!(diagram, diagram, ['shop'])).toEqual(['shop']);
  });
});

describe('the check of groups', () => {
  it('has nothing against valid ones', () => {
    expect(findingsOf(grouped('abcd', { x: 'cb', y: 'd' }))).toEqual([]);
  });

  it('reports unknown, repeated and doubly grouped participants, gaps and empty groups', () => {
    expect(findingsOf(grouped('abcd', { x: 'azab', y: 'bc', z: 'ca', e: '', g: 'q' }))).toEqual([
      ['error', 'unknown-participant', 'x', 'groups.0.participants.1'],
      ['warning', 'repeated-participant', 'x', 'groups.0.participants.2'],
      ['error', 'participant-in-two-groups', 'y', 'groups.1.participants.0'],
      ['error', 'participant-in-two-groups', 'z', 'groups.2.participants.0'],
      ['error', 'participant-in-two-groups', 'z', 'groups.2.participants.1'],
      ['error', 'group-apart', 'z', 'groups.2.participants'],
      ['warning', 'empty-group', 'e', 'groups.3'],
      ['error', 'unknown-participant', 'g', 'groups.4.participants.0'],
    ]);
  });
});

describe('the picture of groups', () => {
  it('has a box around the heads and lifelines of the participants alone', () => {
    const { elements, lifelines, bounds } = layoutSequenceDiagram(diagram);
    const box = elements.get('shop')!;
    const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((id) => elements.get(id)!);
    expect(box.x).toBeLessThan(b!.x);
    expect(box.x).toBeGreaterThan(a!.x + a!.width);
    expect(box.x + box.width).toBeGreaterThan(c!.x + c!.width);
    expect(box.x + box.width).toBeLessThan(d!.x);
    // The name has a line of its own above the heads.
    expect(b!.y - box.y).toBeGreaterThanOrEqual(18);
    expect(box.y + box.height).toBeGreaterThan(lifelines.get('b')!.bottom);
    expect(bounds.y + bounds.height).toBe(box.y + box.height);
  });

  it('makes room for long names beside each other', () => {
    const long = (id: string, member: string) =>
      `  - {id: ${id}, name: ${`${id} name `.repeat(20)}, participants: [${member}]}\n`;
    const { elements, bounds } = layoutSequenceDiagram(
      parseSequenceDiagram(file('abcd', long('x', 'a') + long('y', 'b, c') + long('z', 'd'))),
    );
    const [x, y, z] = ['x', 'y', 'z'].map((id) => elements.get(id)!);
    for (const box of [x!, y!, z!]) expect(box.width).toBeGreaterThan(700);
    expect(x!.x).toBe(bounds.x);
    expect(x!.x + x!.width).toBeLessThan(y!.x);
    expect(y!.x + y!.width).toBeLessThan(z!.x);
  });

  it('keeps the names apart where groups cross, and has no box without a participant', () => {
    const { elements } = layoutSequenceDiagram(grouped('abc', { x: 'ab', y: 'bc', e: '', g: 'q' }));
    expect(elements.get('x')!.y - elements.get('y')!.y).toBeGreaterThanOrEqual(18);
    expect(elements.has('e')).toBe(false);
    expect(elements.has('g')).toBe(false);
  });

  it('draws it first, in its color, and names the participants in the text alternative', () => {
    const svg = renderSequenceDiagramSvg(diagram);
    expect(svg).toContain('In the group Shop: B, C.');
    expect(svg).toContain('stroke="#6eaea3"');
    expect(svg.indexOf('>Shop</text>')).toBeGreaterThan(0);
    expect(svg.indexOf('>Shop</text>')).toBeLessThan(svg.indexOf('stroke-dasharray="4 4"'));
    expect(svg.indexOf('>Shop</text>')).toBeLessThan(svg.indexOf('>B</text>'));
    expect(renderSequenceDiagramSvg(grouped('ab', { e: '' }))).not.toContain('In the group');
  });

  it('has a table in Markdown only when there are groups', () => {
    const page = renderSequenceDiagramMarkdown(grouped('abc', { shop: 'bcq' }), {
      baseName: 'x',
    });
    expect(page).toContain('## Groups');
    expect(page).toMatch(/\| shop\s*\| B, C, q \(unknown\)\s*\|/);
    const plain = parseSequenceDiagram(file('ab', ''));
    expect(renderSequenceDiagramMarkdown(plain, { baseName: 'x' })).not.toContain('Groups');
  });
});

describe('edits of participants with groups', () => {
  const two = grouped('abcde', { x: 'ab', y: 'cd' });

  it.each<[string, string, number, string, Record<string, string>]>([
    ['within its group', 'a', 1, 'bacde', { x: 'ab', y: 'cd' }],
    ['out of its group', 'a', 4, 'bcdea', { x: 'b', y: 'cd' }],
    ['to the border of another group', 'e', 2, 'abecd', { x: 'ab', y: 'cd' }],
    ['into another group', 'a', 2, 'bcade', { x: 'b', y: 'acd' }],
    ['from outside into a group', 'e', 1, 'aebcd', { x: 'abe', y: 'cd' }],
  ])('a participant moved %s', (_what, id, index, participants, groups) => {
    const next = moveParticipant(two, id, index);
    expect(order(next)).toBe(participants);
    expect(membersOf(next)).toEqual(groups);
    expect(findingsOf(next)).toEqual([]);
  });

  it('take the only participant of a group along, and the group away with it', () => {
    const single = grouped('abcd', { x: 'a', y: 'cd' });
    expect(membersOf(moveParticipant(single, 'a', 3))).toEqual({ x: 'a', y: 'cd' });
    expect(membersOf(moveParticipant(single, 'a', 2))).toEqual({ y: 'acd' });
  });

  it('keep a group that is moved as a whole, also past others', () => {
    const next = orderParticipants(two, each('cdeab'), ['a', 'b']);
    expect(membersOf(next)).toEqual({ x: 'ab', y: 'cd' });
    // Moved together, but not beside each other any more.
    expect(membersOf(orderParticipants(two, each('acdeb'), ['a', 'b']))).toEqual({
      x: 'a',
      y: 'cd',
    });
  });

  it('change nothing for the same or an incomplete order', () => {
    expect(orderParticipants(two, each('abcde'), ['a'])).toBe(two);
    expect(orderParticipants(two, each('edc'), ['a'])).toBe(two);
    expect(moveParticipant(two, 'gone', 0)).toBe(two);
  });

  it('take a deleted participant out, and the group with its last one', () => {
    const left = removeParticipant(two, 'a');
    expect(membersOf(left)).toEqual({ x: 'b', y: 'cd' });
    expect(membersOf(removeParticipant(left, 'b'))).toEqual({ y: 'cd' });
    expect(cutSequenceElements(two, each('abcd'))).not.toHaveProperty('groups');
  });

  it('copy the group with its participants, and paste it for those that are added', () => {
    const copy = copySequenceElements(diagram, ['c'])!;
    expect(copy.groups).toEqual([{ ...diagram.groups![0], participants: ['c'] }]);
    const { diagram: pasted, ids } = pasteSequenceElements(diagram, copy);
    expect(pasted.groups).toEqual([
      diagram.groups![0],
      { id: 'group-1', name: 'Shop', color: 'teal', participants: ids },
    ]);
    // With a message, the participants that are there are taken, so nothing is added.
    const message = copySequenceElements(diagram, ['m', 'b'])!;
    expect(pasteSequenceElements(diagram, message).diagram.groups).toEqual(diagram.groups);
    expect(copySequenceElements(diagram, ['a'])).not.toHaveProperty('groups');
  });

  it('give no new element the id of a group or of a participant only a group names', () => {
    const next = addParticipant(
      parseSequenceDiagram(
        file('ab', '  - {id: participant-1, name: X, participants: [participant-2]}\n'),
      ),
      { name: 'New', kind: 'participant' },
    );
    expect(next.participants.at(-1)!.id).toBe('participant-3');
  });

  it('keep every group valid, whatever is moved, deleted, copied and pasted', () => {
    // Runs of participants, every other one a group.
    const valid = fc
      .array(fc.integer({ min: 1, max: 3 }), { minLength: 1, maxLength: 5 })
      .map((sizes) => {
        const ids = each('abcdefghijklnop');
        const runs = sizes.map((size) => ids.splice(0, size).join(''));
        const groups = runs.flatMap((run, i) => (i % 3 === 2 ? [] : [[`g${i}`, run] as const]));
        return grouped(runs.join(''), Object.fromEntries(groups));
      });
    const change = fc.record({
      what: fc.constantFrom('move', 'order', 'remove', 'paste', 'cut', 'add'),
      picks: fc.array(fc.nat(20), { minLength: 1, maxLength: 4 }),
      index: fc.nat(12),
      message: fc.boolean(),
    });
    type Change = { what: string; picks: number[]; index: number; message: boolean };
    const apply = (at: SequenceDiagram, { what, picks, index, message }: Change) => {
      const all = at.participants.map(({ id }) => id);
      if (all.length === 0) return addParticipant(at, { name: 'N', kind: 'actor' });
      const chosen = [...new Set(picks.map((pick) => all[pick % all.length]!))];
      if (what === 'move') return moveParticipant(at, chosen[0]!, index);
      if (what === 'remove') return removeParticipant(at, chosen[0]!);
      if (what === 'cut') return cutSequenceElements(at, chosen);
      if (what === 'add') return addParticipant(at, { name: 'N', kind: 'actor' });
      if (what === 'paste') {
        const copy = copySequenceElements(at, message ? [...chosen, 'm'] : chosen);
        return copy ? pasteSequenceElements(at, copy).diagram : at;
      }
      const others = all.filter((id) => !chosen.includes(id));
      // The moved ones go to places of their own among the others.
      const next = chosen.reduce<string[]>((line, id, i) => {
        line.splice((index * (i + 1)) % (line.length + 1), 0, id);
        return line;
      }, others);
      return orderParticipants(at, next, chosen);
    };
    fc.assert(
      fc.property(valid, fc.array(change, { maxLength: 8 }), (start, changes) => {
        let now = start;
        for (const next of changes) {
          now = apply(now, next);
          expect(findingsOf(now)).toEqual([]);
          expect(parseSequenceDiagram(serializeSequenceDiagram(now))).toEqual(now);
        }
      }),
      { numRuns: 300 },
    );
  });
});

describe('the comparison of groups', () => {
  const changesOf = (from: SequenceDiagram, to: SequenceDiagram) =>
    sequenceDiagramKind.diff!(from, to).changes.filter(({ element }) => element === 'group');

  it('reports added, removed and changed groups', () => {
    const from = grouped('abcd', { x: 'ab', y: 'c' });
    const to = parseSequenceDiagram(
      file(
        'abcd',
        '  - {id: x, name: X, color: red, participants: [a]}\n  - {id: z, name: z, participants: [d]}\n',
      ),
    );
    expect(changesOf(from, to)).toEqual([
      { change: 'removed', element: 'group', name: 'y', id: 'y' },
      { change: 'added', element: 'group', name: 'z', id: 'z' },
      {
        change: 'changed',
        element: 'group',
        name: 'X',
        id: 'x',
        fields: [
          { field: 'name', old: 'x', new: 'X' },
          { field: 'color', old: null, new: 'red' },
          { field: 'participants', old: ['a', 'b'], new: ['a'] },
        ],
      },
    ]);
    expect(changesOf(from, from)).toEqual([]);
  });

  it('draws them with their marks, a removed one with its removed participants', () => {
    const svg = renderSequenceDiagramDiffSvg(
      grouped('abcd', { old: 'cd', stays: 'ab' }),
      grouped('ab', { stays: 'a', new: 'b' }),
    );
    for (const name of ['old', 'stays', 'new']) expect(svg).toContain(`>${name}</text>`);
    // The group and its two participants; the group alone.
    expect(svg.match(/class="mark-removed"/g)).toHaveLength(3);
    expect(svg.match(/class="mark-added"/g)).toHaveLength(1);
  });
});

/** The boxes Mermaid itself reads from a text; it throws when its parser refuses it. */
async function boxesOf(text: string) {
  await mermaid.parse(text);
  const { db } = (await mermaid.mermaidAPI.getDiagramFromText(text)) as unknown as {
    db: { getBoxes(): { name: string; fill: string; actorKeys: string[] }[] };
  };
  return db.getBoxes().map(({ name, fill, actorKeys }) => [name, fill, actorKeys]);
}

describe('groups in Mermaid', () => {
  const read = (...lines: string[]) =>
    readSequenceDiagramMermaid(`sequenceDiagram\n${lines.join('\n')}\n`);

  it('are written as boxes that Mermaid reads', async () => {
    const text = renderSequenceDiagramMermaid(diagram);
    expect(text).toContain(
      '  participant p0 as A\n  box rgba(110, 174, 163, 0.15) Shop\n    participant p1 as B\n    participant p2 as C\n  end\n  participant p3 as D\n',
    );
    expect(await boxesOf(text)).toEqual([['Shop', 'rgba(110, 174, 163, 0.15)', ['p1', 'p2']]]);
    // The first word is no color.
    const blue = parseSequenceDiagram(
      file('ab', '  - {id: x, name: Blue team, participants: [a]}\n'),
    );
    expect(await boxesOf(renderSequenceDiagramMermaid(blue))).toEqual([
      ['Blue team', 'transparent', ['p0']],
    ]);
  });

  it('stay the same when the text is read again', () => {
    const special = parseSequenceDiagram(
      file(
        'abcd',
        '  - {id: x, name: "Blue; (EU) #1: end", participants: [a]}\n  - {id: y, name: Y, color: "#12abef", participants: [b, c]}\n  - {id: z, name: Z, color: amber, participants: [d]}\n',
      ),
    );
    const { model, notes } = readSequenceDiagramMermaid(renderSequenceDiagramMermaid(special));
    expect(
      model.groups?.map(({ name, color, participants }) => [name, color, participants]),
    ).toEqual([
      ['Blue; (EU) #1: end', undefined, ['p0']],
      ['Y', '#12abef', ['p1', 'p2']],
      ['Z', 'amber', ['p3']],
    ]);
    expect(model).not.toHaveProperty('description');
    expect(notes).toEqual([]);
  });

  it('leave out a created participant, and write a group that is apart as several boxes', async () => {
    const created = grouped('abc', { x: 'bc' });
    const text = renderSequenceDiagramMermaid({
      ...created,
      messages: [{ id: 'm', from: 'a', to: 'c', kind: 'create' }],
    });
    expect(await boxesOf(text)).toEqual([['x', 'transparent', ['p1']]]);
    const apart = renderSequenceDiagramMermaid(grouped('abc', { x: 'ac', e: '' }));
    expect((await boxesOf(apart)).map(([name, , members]) => [name, members])).toEqual([
      ['x', ['p0']],
      ['x', ['p2']],
    ]);
  });

  it.each<[string, string, string | undefined, string[]]>([
    ['box Shop', 'Shop', undefined, []],
    ['box Aqua Shop floor', 'Shop floor', '#00ffff', []],
    ['box transparent Aqua', 'Aqua', undefined, []],
    ['box rgb(33,66,99) Shop', 'Shop', '#214263', []],
    ['box rgb(100% 0% 300 / 10%) Shop (EU)', 'Shop (EU)', '#ff00ff', []],
    ['box hsl(120, 50%, 50%) Shop', 'Shop', undefined, ['Colors of boxes']],
    ['box rgb(x) Shop', 'Shop', undefined, ['Colors of boxes']],
    ['box', 'Group', undefined, ['Boxes without a name']],
    ['box lightblue', 'Group', '#add8e6', ['Boxes without a name']],
  ])('read %s', (line, name, color, notices) => {
    const { model, notes } = read(line, 'participant A', 'actor B', 'end', 'A->>B: x');
    expect(model.groups).toEqual([
      { id: name, name, ...(color && { color }), participants: ['A', 'B'] },
    ]);
    expect(notes).toHaveLength(notices.length);
    notices.forEach((notice, i) => expect(notes[i]).toContain(notice));
  });

  it('are valid whatever the boxes hold, with a notice for an empty one', () => {
    const { model, notes } = read(
      'participant A',
      'participant B',
      'participant C',
      'box One',
      'participant A',
      'participant C',
      'end',
      'box Two',
      'participant C',
      'end',
      'box One',
      'participant D',
      'end',
      'rect rgb(0, 0, 0)',
      'A->>D: x',
      'end',
    );
    expect(order(model)).toBe('ACBD');
    expect(membersOf(model)).toEqual({ One: 'AC', 'One-2': 'D' });
    expect(findingsOf(model)).toEqual([]);
    expect(notes).toEqual([
      'Boxes without participants are left out.',
      'Coloured backgrounds (rect) are left out.',
    ]);
  });
});

describe('groups in PlantUML', () => {
  it('are written as boxes, with a light tint of the color', () => {
    expect(renderSequenceDiagramPlantUml(diagram)).toContain(
      'participant "A" as p0\nbox "Shop" #e9f3f1\n  participant "B" as p1\n  participant "C" as p2\nend box\nparticipant "D" as p3\n',
    );
  });

  it('name in a comment what no box can show', () => {
    const text = renderSequenceDiagramPlantUml(grouped('ab', { x: 'aq', y: 'ab', e: '' }));
    expect(text).toContain(
      "' unknown participants of the group x: q\n' p0 is also in the group y\n' group without known participants: e\n",
    );
    expect(text).toContain('box "x"\n  participant "A" as p0\nend box\nbox "y"\n');
  });
});

describe('the edits of groups', () => {
  const names = (at: SequenceDiagram) => (at.groups ?? []).map((g) => g.participants.join(''));

  it('group participants that stand beside each other, from left to right', () => {
    const next = addGroup(diagram, { name: 'Back', participants: ['d'] });
    expect(next.groups?.at(-1)).toEqual({ id: 'group-1', name: 'Back', participants: ['d'] });
    const all = addGroup(parseSequenceDiagram(file('abc', '')), {
      name: 'All',
      participants: ['c', 'a', 'b'],
    });
    expect(names(all)).toEqual(['abc']);
  });

  it.each<[string, string, string[]]>([
    ['apart', 'G', ['a', 'd']],
    ['in a group already', 'G', ['c', 'd']],
    ['unknown', 'G', ['d', 'x']],
    ['none', 'G', []],
    ['without a name', '', ['d']],
  ])('make no group of participants that are %s', (_, name, participants) => {
    expect(addGroup(diagram, { name, participants })).toBe(diagram);
  });

  it('rename and color a group, which keeps its name rather than none', () => {
    const next = changeGroup(diagram, 'shop', { name: 'Store', color: 'red' });
    expect(next.groups).toEqual([
      { id: 'shop', name: 'Store', color: 'red', participants: ['b', 'c'] },
    ]);
    expect(changeGroup(next, 'shop', { color: undefined }).groups![0]).not.toHaveProperty('color');
    expect(changeGroup(diagram, 'shop', { name: '' })).toBe(diagram);
    expect(changeGroup(diagram, 'nobody', { name: 'X' })).toBe(diagram);
  });

  it('take a group apart without its participants', () => {
    const next = removeGroup(diagram, 'shop');
    expect(next).not.toHaveProperty('groups');
    expect(next.participants).toBe(diagram.participants);
    expect(removeGroup(diagram, 'b')).toBe(diagram);
  });

  it('let a participant at the edge leave its group, and none from between others', () => {
    const three = grouped('abcd', { shop: 'abc' });
    expect(names(leaveGroup(three, 'c'))).toEqual(['ab']);
    expect(names(leaveGroup(three, 'a'))).toEqual(['bc']);
    expect(leaveGroup(three, 'b')).toBe(three);
    expect(leaveGroup(three, 'd')).toBe(three);
    expect(leaveGroup(grouped('ab', { one: 'a' }), 'a')).not.toHaveProperty('groups');
  });
});
