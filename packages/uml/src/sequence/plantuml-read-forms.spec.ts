// The short forms of hand-written PlantUML sequence diagrams.

import { DiagramFormatError } from '@gravionlabs/cartouche-format';
import {
  isFragment,
  isRef,
  parseSequenceDiagram,
  readSequenceDiagramPlantUml,
  serializeSequenceDiagram,
  type SequenceItem,
} from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';
import { plantUmlKind } from '../plantuml-kind';

const diagram = (...lines: string[]) => ['@startuml', ...lines, '@enduml'].join('\n');

/** Reads into a diagram that can be saved and opened. */
function read(...lines: string[]) {
  const result = readSequenceDiagramPlantUml(diagram(...lines));
  expect(parseSequenceDiagram(serializeSequenceDiagram(result.model))).toEqual(result.model);
  return result;
}

/** `from>to kind` of each message, with `+` when it activates. */
const messagesOf = (items: readonly SequenceItem[]): string[] =>
  items.map((m) =>
    isFragment(m)
      ? m.fragment
      : isRef(m)
        ? m.ref
        : `${m.from}>${m.to} ${m.kind}${m.activate ? ' +' : ''}`,
  );

const DEACTIVATIONS =
  'An activation ends after the next reply of its participant; other ends are lost.';
const CLOSED = 'A "--" where no activation is open is left out.';
const OUTSIDE = 'Messages from or to outside the diagram are left out.';
const STYLES = 'Colors and other styles of arrows and activations are left out.';

describe('readSequenceDiagramPlantUml, lifelines after a message', () => {
  it('activates with ++, ends with --, creates with ** and destroys with !!', () => {
    const { model, notes } = read(
      'A -> B ++ : go',
      'B -> C ** : new',
      'B -> C !! : delete',
      'B --> A -- : done',
    );

    expect(messagesOf(model.messages)).toEqual([
      'A>B sync +',
      'B>C create',
      'B>C destroy',
      'B>A reply',
    ]);
    expect(notes).toEqual([]);
  });

  it('takes --++ and ++-- with a color', () => {
    const { model, notes } = read(
      'A -> B ++ #gold',
      'B -> C --++ #005500 : hand over',
      'C --> A ++--',
    );

    expect(messagesOf(model.messages)).toEqual(['A>B sync +', 'B>C sync +', 'C>A reply +']);
    // B ends its activation with a message that is no reply.
    expect(notes).toEqual([STYLES, DEACTIVATIONS]);
  });

  it.each([
    ['A->B--++: hi', 'A>B sync +'],
    ['A -> B--++ : hi', 'A>B sync +'],
    ['A->B++--', 'A>B sync +'],
    ['A->"B"--++ #gold: hi', 'A>B sync +'],
    ['A->B++: hi', 'A>B sync +'],
    ['A->B--: hi', 'A>B sync'],
    ['A->o--: hi', 'A>o sync'],
    ['A->x--++: hi', 'A>x sync +'],
  ])('reads %s, with the marks directly after the name', (line, message) => {
    expect(messagesOf(read(line).model.messages)).toEqual([message]);
    expect(messagesOf(read('A -> B', line).model.messages)).toEqual(['A>B sync', message]);
  });

  it('leaves out a -- that closes nothing, with a notice', () => {
    const { model, notes } = read('A --> B --');

    expect(messagesOf(model.messages)).toEqual(['A>B reply']);
    expect(notes).toEqual([CLOSED]);
  });

  it('counts an activation as closed by -- or deactivate only once', () => {
    expect(read('A -> B ++', 'B --> A --', 'B --> A --').notes).toEqual([CLOSED]);
    expect(read('A -> B ++', 'B --> A', 'deactivate B', 'B --> A --').notes).toEqual([CLOSED]);
    expect(read('A -> B ++', 'destroy B', 'B --> A --').notes).toContain(CLOSED);
  });

  it('answers with return the message of the last open activation', () => {
    const { model, notes } = read(
      'A -> B ++',
      'B -> C',
      'activate C',
      'return inner\\ntext',
      'return outer',
    );

    expect(messagesOf(model.messages)).toEqual([
      'A>B sync +',
      'B>C sync +',
      'C>B reply',
      'B>A reply',
    ]);
    expect(model.messages.map((m) => !isFragment(m) && !isRef(m) && m.text)).toEqual([
      undefined,
      undefined,
      'inner\ntext',
      'outer',
    ]);
    expect(notes).toEqual([]);
  });

  it('skips activations that ended when it looks for the one to return from', () => {
    const { model } = read('A -> B ++', 'B -> C ++', 'B -> D --', 'return');

    // B ended its activation; that of C is the last open one.
    expect(messagesOf(model.messages).at(-1)).toBe('C>B reply');
  });

  it.each([
    [['return x'], 2],
    [['A -> B', 'return x'], 3],
    [['A -> B ++', 'return', '  return'], 4],
    [['A -> B ++', 'destroy B', 'return'], 4],
  ])('refuses the return of %j without an open activation', (lines, line) => {
    let error: unknown;
    try {
      readSequenceDiagramPlantUml(diagram(...lines));
    } catch (thrown) {
      error = thrown;
    }

    expect(error).toBeInstanceOf(DiagramFormatError);
    expect(error).toMatchObject({
      message: 'There is no activation for this "return" to end',
      range: { line, column: lines.at(-1)!.indexOf('return') + 1 },
    });
  });

  it('activates and returns on its own with autoactivate on', () => {
    const { model, notes } = read(
      'autoactivate on',
      'A -> B',
      'B ->> C',
      'return',
      'B --> A',
      'autoactivate off',
      'A -> B',
    );

    expect(messagesOf(model.messages)).toEqual([
      'A>B sync +',
      'B>C async +',
      'C>B reply',
      'B>A reply',
      'A>B sync',
    ]);
    expect(notes).toEqual([]);
  });

  it('does not autoactivate after ** or for a lost message', () => {
    const { model } = read('autoactivate on', 'A -> B **', 'A ->x C');

    expect(messagesOf(model.messages)).toEqual(['A>B create', 'A>C async']);
  });

  it('refuses autoactivate without on or off', () => {
    expect(() => readSequenceDiagramPlantUml(diagram('autoactivate yes'))).toThrow(
      '"on" or "off" is expected',
    );
  });
});

describe('readSequenceDiagramPlantUml, fragments, notes and references', () => {
  it.each([
    ['group loop 1000 times', 'loop', '1000 times'],
    ['group Alt [when paid]', 'alt', 'when paid'],
    ['group opt', 'opt', undefined],
    ['group Payment [card]', 'opt', 'Payment [card]'],
    ['group My own label', 'opt', 'My own label'],
    ['group', 'opt', undefined],
  ])('reads %s', (line, fragment, label) => {
    const { model, notes } = read(line, 'A -> B', 'end group');

    expect(model.messages[0]).toMatchObject({ fragment, ...(label && { label }) });
    expect((model.messages[0] as { label?: string }).label).toBe(label);
    expect(notes).toEqual([
      'Groups are read as the fragment their first word names, else as "opt".',
    ]);
  });

  it('refuses another word after end', () => {
    expect(() => readSequenceDiagramPlantUml(diagram('loop', 'end it'))).toThrow('Unexpected text');
  });

  it('reads notes over several lines, also hnote and rnote, and ref over … end ref', () => {
    const { model, notes } = read(
      'A -> B',
      'note left',
      '  first',
      '  second',
      'end note',
      'hnote over A, B',
      '  hexagon',
      'endhnote',
      'rnote over B #FFAAAA : box',
      'ref over A, B',
      '  see the',
      '  other one',
      'end ref',
    );

    expect(model.notes).toEqual([
      { on: ['A'], after: 'm1', text: 'first\nsecond' },
      { on: ['A', 'B'], after: 'm1', text: 'hexagon' },
      { on: ['B'], after: 'm1', text: 'box' },
    ]);
    expect(model.messages[1]).toEqual({ id: 'r1', ref: 'see the\nother one', over: ['A', 'B'] });
    expect(notes).toEqual([
      'Notes left or right are read as notes on a participant.',
      'Shapes of hnote and rnote are drawn as notes.',
      'Colors of notes are left out.',
    ]);
  });

  it.each([
    [['note over A', 'text'], 'The "end note" is missing'],
    [['ref over A', 'text'], 'The "end ref" is missing'],
    [['note over A', '', 'end note'], 'A text is expected'],
  ])('refuses %j', (lines, message) => {
    expect(() => readSequenceDiagramPlantUml(diagram(...lines))).toThrow(message);
  });
});

describe('readSequenceDiagramPlantUml, participants', () => {
  it('reads queues and collections as participants', () => {
    const { model, notes } = read('queue Q', 'collections "All of them" as C', 'create queue R');

    expect(model.participants.map((p) => [p.name, p.kind])).toEqual([
      ['Q', 'participant'],
      ['All of them', 'participant'],
      ['R', 'participant'],
    ]);
    expect(notes).toContain('Collections and queues are read as participants.');
  });

  it('places participants by order and leaves out colors and stereotypes', () => {
    const { model, notes } = read(
      'participant Last order 30',
      'participant First <<(C,#ADD1B2) Testable>> order 10 #99FF99',
      'participant Plain',
      'actor "Second one" as S order 20',
    );

    expect(model.participants.map((p) => p.name)).toEqual(['Plain', 'First', 'Second one', 'Last']);
    expect(notes).toEqual([
      'Colors of participants are left out.',
      'Stereotypes of participants are left out.',
    ]);
  });

  it('keeps those of a box together when order places them', () => {
    const { model } = read(
      'box "In"',
      'participant A order 3',
      'participant B order 1',
      'end box',
      'participant C order 2',
    );

    expect(model.participants.map((p) => p.name)).toEqual(['B', 'A', 'C']);
    expect(model.groups![0]!.participants).toEqual(['B', 'A']);
  });
});

describe('readSequenceDiagramPlantUml, arrows', () => {
  it.each([
    ['A -[#red]> B', 'A>B sync', [STYLES]],
    ['A -[#0000FF,bold]->> B', 'A>B reply', [STYLES]],
    ['A -[dashed]> B', 'A>B reply', [STYLES]],
    ['A ---> B', 'A>B reply', []],
    ['A -\\ B', 'A>B sync', ['Half arrowheads are drawn as whole ones.']],
    ['A -\\\\ B', 'A>B async', ['Half arrowheads are drawn as whole ones.']],
    ['A //-- B', 'B>A reply', ['Half arrowheads are drawn as whole ones.']],
    ['A ->x B', 'A>B async', ['Crosses of lost messages are drawn as arrowheads.']],
    ['A x<-- B', 'B>A reply', ['Crosses of lost messages are drawn as arrowheads.']],
    ['A ->o B', 'A>B sync', ['Circles at the ends of arrows are left out.']],
    [
      'A o\\\\-- B',
      'B>A reply',
      ['Circles at the ends of arrows are left out.', 'Half arrowheads are drawn as whole ones.'],
    ],
    ['A <-> B', 'A>B sync', ['Arrows with two ends keep only one of them.']],
    ['A <<-->> B', 'A>B reply', ['Arrows with two ends keep only one of them.']],
  ])('reads %s', (line, message, expected) => {
    const { model, notes } = read('participant A', 'participant B', `${line} : x`);

    expect(messagesOf(model.messages)).toEqual([message]);
    expect(notes).toEqual(expected);
  });

  it.each([
    ['A->x: hi', 'A>x sync'],
    ['A->o : hi', 'A>o sync'],
    ['A->o', 'A>o sync'],
    ['x->o: hi', 'x>o sync'],
    ['o<-x: hi', 'x>o sync'],
    ['A-->>x ++ : hi', 'A>x reply +'],
    ['A->x.y: hi', 'A>x.y sync'],
    ['A-\\\\o: hi', 'A>o async'],
  ])('reads the x or o of %s as a participant', (line, message) => {
    const { model, notes } = read(line);

    expect(messagesOf(model.messages)).toEqual([message]);
    expect(notes).not.toContain('Crosses of lost messages are drawn as arrowheads.');
    expect(notes).not.toContain('Circles at the ends of arrows are left out.');
  });

  it.each(['A->x B', 'A ->x "B"', 'A ->x"B"', 'A ->x {tip} B'])(
    'reads the x of %s as a cross',
    (line) => {
      const { model, notes } = read(line);

      expect(messagesOf(model.messages)).toEqual(['A>B async']);
      expect(notes).toContain('Crosses of lost messages are drawn as arrowheads.');
    },
  );

  it.each(['[-> A', '[o-> A', '[x<- A', 'A ->]', 'A ->o]', '?-> A', 'A ->?', 'A <-]'])(
    'leaves out %s, which goes from or to outside',
    (line) => {
      const { model, notes } = read('A -> B', `${line} : x`);

      expect(messagesOf(model.messages)).toEqual(['A>B sync']);
      expect(notes).toEqual([OUTSIDE]);
      expect(plantUmlKind(diagram(`${line} : x`)).kind).toBe('sequence');
    },
  );

  it('lets return end an activation that a message from outside started', () => {
    const { model, notes } = read('[-> A ++', 'A -> B', 'return done');

    expect(messagesOf(model.messages)).toEqual(['A>B sync']);
    expect(notes).toEqual([OUTSIDE]);
    expect(read('[-> A', 'activate A', 'return').notes).toContain(OUTSIDE);
  });
});

describe('readSequenceDiagramPlantUml, what is left out', () => {
  it.each([
    ['== Initialization ==', 'Dividers (==) are left out.'],
    ['...', 'Delays (...) are left out.'],
    ['... 5 minutes later ...', 'Delays (...) are left out.'],
    ['|||', 'Extra space (|||) is left out.'],
    ['||45||', 'Extra space (|||) is left out.'],
    ['newpage A title', 'Page breaks (newpage) are left out.'],
    ['mainframe This <b>one</b>', 'The mainframe is left out.'],
    ['hide footbox', '"hide footbox" is left out.'],
    ['{start} <-> {end} : some time', 'Anchors and the durations between them are left out.'],
    ['url of A is [[http://example.com]]', 'Links are left out.'],
  ])('leaves out %s', (line, notice) => {
    const { model, notes } = read('A -> B', line, line);

    expect(model.messages).toHaveLength(1);
    expect(notes).toEqual([notice]);
  });

  it('leaves out anchors and links of messages and participants', () => {
    const { model, notes } = read(
      'participant A [[http://example.com/a]]',
      '{start} A -> B [[http://example.com]] : see [[http://example.com{tip} the docs]]',
    );

    expect(model.messages[0]).toMatchObject({ text: 'see the docs' });
    expect(notes).toEqual([
      'Anchors and the durations between them are left out.',
      'Links are left out.',
    ]);
  });

  it.each([
    ['A -> B --++ [[http://a.b]] : hi', 'hi'],
    ['A -> B --++ [[http://a.b]]', ''],
    ['A -> B --++ #gold [[http://a.b]] : hi', 'hi'],
    ['A -> B ++-- [[http://a.b]] : hi', 'hi'],
    ['A->o--[[http://a.b]]: hi', 'hi'],
  ])('leaves out the link after the marks in %s', (line, text) => {
    const { model, notes } = read(line);

    expect(model.messages).toMatchObject([{ kind: 'sync', ...(text && { text }) }]);
    expect(notes).toContain('Links are left out.');
  });

  it.each([
    '== a -> b ==',
    '... o... ...',
    'return',
    'autoactivate on',
    'hnote over A : x',
    '[-> A',
    'A -\\ B',
  ])('takes a text with %s for a sequence diagram', (line) => {
    expect(plantUmlKind(diagram(line, 'A -> B --++ : x')).kind).toBe('sequence');
  });

  it('does not look for the kind in the lines of a reference', () => {
    expect(plantUmlKind(diagram('ref over A', 'class B', 'end ref')).kind).toBe('sequence');
  });

  it.each([
    ['A -> B', ' ++'],
    ['A -> B', ' --++'],
    ['A -- B', ' --++'],
    ['A -> B', ' ++--'],
    ['A -> B --++ ', '[['],
    ['A -> B --++ ', '"[['],
    ['A -', '['],
    ['A ->x', ' '],
    ['[', '['],
    ['participant A ', '<<'],
    ['participant A ', '#a '],
    ['A -> B : ', '[['],
    ['{a', 'a'],
  ])('reads a long line of %j and %j in linear time', (start, piece) => {
    const before = Date.now();
    let thrown: unknown;
    try {
      readSequenceDiagramPlantUml(diagram(`${start}${piece.repeat(100_000)}`));
    } catch (error) {
      thrown = error;
    }
    expect([undefined, DiagramFormatError]).toContain((thrown as object | undefined)?.constructor);
    expect(Date.now() - before).toBeLessThan(5000);
  });
});

describe('readSequenceDiagramPlantUml, details of a creation and of the title', () => {
  it('takes a color and order after create, and a link in the title', () => {
    const { model, notes } = read(
      'title See [[http://example.com the docs]]',
      'participant A order 2',
      'create B #red order 1',
      'A -> B',
    );

    expect(model.name).toBe('See the docs');
    expect(model.participants.map((p) => p.name)).toEqual(['B', 'A']);
    expect(notes).toEqual(['Colors of participants are left out.', 'Links are left out.']);
  });
});
