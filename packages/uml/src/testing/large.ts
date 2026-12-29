// Large diagrams for the benchmarks and their tests, the same on every run.

import {
  USE_CASE_DIAGRAM_KIND,
  USE_CASE_DIAGRAM_VERSION,
  type UseCaseDiagram,
  type UseCaseElement,
  type UseCaseRelation,
} from '../use-case/model';
import {
  DEPLOYMENT_DIAGRAM_KIND,
  DEPLOYMENT_DIAGRAM_VERSION,
  type DeploymentDiagram,
  type DeploymentElement,
  type DeploymentRelation,
} from '../deployment/model';
import {
  CLASS_DIAGRAM_KIND,
  CLASS_DIAGRAM_VERSION,
  type Class,
  type ClassDiagram,
  type Package,
  type Relation,
  type RelationKind,
} from '../class/model';
import {
  ACTIVITY_DIAGRAM_KIND,
  ACTIVITY_DIAGRAM_VERSION,
  type ActivityDiagram,
  type ActivityFlow,
  type ActivityNode,
} from '../activity/model';
import {
  COMPONENT_DIAGRAM_KIND,
  COMPONENT_DIAGRAM_VERSION,
  COMPONENT_RELATION_KINDS,
  type ComponentDiagram,
  type ComponentElement,
  type ComponentRelation,
} from '../component/model';
import {
  STATE_DIAGRAM_KIND,
  STATE_DIAGRAM_VERSION,
  type State,
  type StateDiagram,
  type Transition,
} from '../state/model';
import {
  MESSAGE_KINDS,
  PARTICIPANT_KINDS,
  SEQUENCE_DIAGRAM_KIND,
  SEQUENCE_DIAGRAM_VERSION,
  type Note,
  type Participant,
  type SequenceDiagram,
  type SequenceItem,
} from '../sequence/model';

/** A small seeded random number generator (mulberry32): the same seed gives the same numbers. */
function seededRandom(seed: number): (below: number) => number {
  let a = seed >>> 0;
  return (below) => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * below);
  };
}

/**
 * A class diagram of `count` classes in packages of ten, each with 4 attributes and 3 methods, and
 * 1.3 relations per class of all kinds. A relation goes from a class to any earlier one, so
 * inheritance has no cycle; every 10th class is an interface, which the realizations
 * point to. There are no positions: the layout places everything.
 */
export function largeClassDiagram(count: number, seed = 1): ClassDiagram {
  const random = seededRandom(seed);

  const packages: Package[] = Array.from({ length: Math.ceil(count / 10) }, (_, i) => ({
    id: `pkg-${i + 1}`,
    name: `Package${i + 1}`,
    layer: ['domain', 'application', 'infrastructure'][i % 3]!,
  }));

  const classes: Class[] = Array.from({ length: count }, (_, i) => ({
    id: `class-${i + 1}`,
    name: `Class${i + 1}`,
    package: `pkg-${Math.floor(i / 10) + 1}`,
    ...(i % 10 === 0 ? { stereotype: 'interface' } : {}),
    attributes: Array.from({ length: 4 }, (_, a) => ({
      visibility: a === 0 ? ('+' as const) : ('-' as const),
      name: `attribute${a + 1}`,
      type: ['string', 'number', 'Date', `Class${random(count) + 1}`][a]!,
    })),
    methods: Array.from({ length: 3 }, (_, m) => ({
      visibility: m === 2 ? ('#' as const) : ('+' as const),
      name: `method${m + 1}`,
      params: m === 0 ? '' : 'id: string, count: number',
      returns: m === 2 ? '' : 'void',
    })),
    ...(i % 20 === 7 ? { notes: [`Class ${i + 1} is one of many.`] } : {}),
  }));

  const kinds: readonly RelationKind[] = [
    'association',
    'dependency',
    'inheritance',
    'aggregation',
    'composition',
  ];
  const relations: Relation[] = Array.from({ length: Math.round(count * 1.3) }, (_, i) => {
    // Every class but the first has a relation; the further ones start anywhere.
    const from = i < count - 1 ? i + 1 : 1 + random(count - 1);
    let to = random(from);
    const realization = i % 9 === 4;
    if (realization) to -= to % 10;
    const kind = realization ? 'realization' : kinds[random(kinds.length)]!;
    return {
      id: `relation-${i + 1}`,
      kind,
      from: `class-${from + 1}`,
      to: `class-${to + 1}`,
      ...(i % 4 === 0 ? { label: `uses ${i + 1}` } : {}),
      ...(kind === 'composition' || kind === 'aggregation'
        ? { multiplicity: { from: '1', to: '0..*' } }
        : {}),
    };
  });

  return {
    kind: CLASS_DIAGRAM_KIND,
    version: CLASS_DIAGRAM_VERSION,
    name: `Large class diagram (${count} classes)`,
    packages,
    classes,
    relations,
  };
}

/**
 * {@link largeClassDiagram} with its packages in others, three levels deep: every five of them lie in
 * a package, and every two of those in another.
 */
export function largeNestedClassDiagram(count: number, seed = 1): ClassDiagram {
  const diagram = largeClassDiagram(count, seed);
  const around = (inner: readonly Package[], per: number, prefix: string) => ({
    inside: inner.map((p, i) => ({ ...p, parent: `${prefix}-${Math.floor(i / per) + 1}` })),
    outer: Array.from({ length: Math.ceil(inner.length / per) }, (_, i): Package => ({
      id: `${prefix}-${i + 1}`,
      name: `${prefix}${i + 1}`,
    })),
  });
  const modules = around(diagram.packages, 5, 'module');
  const systems = around(modules.outer, 2, 'system');
  return { ...diagram, packages: [...systems.outer, ...systems.inside, ...modules.inside] };
}

/**
 * A sequence diagram of `count` messages between 12 participants. Calls and their replies come in
 * turn; in every 20 messages there is an `alt` with a `loop` around an `opt`, and a `par`, and
 * there is a note after every 10th message.
 */
export function largeSequenceDiagram(count: number, seed = 1): SequenceDiagram {
  const random = seededRandom(seed);
  const [sync, async, reply] = MESSAGE_KINDS;

  const participants: Participant[] = Array.from({ length: 12 }, (_, i) => ({
    id: `participant-${i + 1}`,
    name: `Participant ${i + 1}`,
    kind: PARTICIPANT_KINDS[i % PARTICIPANT_KINDS.length]!,
  }));
  const participant = (i: number) => participants[i]!.id;

  const notes: Note[] = [];
  let made = 0;
  /** The next `length` messages, or fewer when `count` is reached. */
  const run = (length: number): SequenceItem[] => {
    const items: SequenceItem[] = [];
    let call: { from: string; to: string } | undefined;
    for (let i = 0; i < length && made < count; i++) {
      const id = `message-${++made}`;
      const from = random(participants.length);
      const to = participant((from + 1 + random(participants.length - 1)) % participants.length);
      if (call) {
        items.push({ id, from: call.to, to: call.from, text: `result ${made}`, kind: reply });
        call = undefined;
      } else if (made % 7 === 0) {
        items.push({ id, from: participant(from), to, text: `event${made}`, kind: async });
      } else {
        call = { from: participant(from), to };
        items.push({
          id,
          ...call,
          text: `call${made}(id)`,
          kind: sync,
          ...(made % 3 === 0 ? { activate: true } : {}),
        });
      }
      if (made % 10 === 0) notes.push({ on: [to], after: id, text: `Note after ${id}` });
    }
    return items;
  };

  const messages: SequenceItem[] = [];
  while (made < count) {
    messages.push(...run(4));
    if (made >= count) break;
    messages.push({
      fragment: 'alt',
      label: 'found',
      messages: [
        ...run(2),
        {
          fragment: 'loop',
          label: 'for each line',
          messages: [...run(2), { fragment: 'opt', label: 'changed', messages: run(2) }],
        },
      ],
      else: [{ label: 'not found', messages: run(4) }],
    });
    if (made >= count) break;
    messages.push({ fragment: 'par', messages: run(3), else: [{ messages: run(3) }] });
  }

  return {
    kind: SEQUENCE_DIAGRAM_KIND,
    version: SEQUENCE_DIAGRAM_VERSION,
    name: `Large sequence diagram (${count} messages)`,
    participants,
    messages,
    notes,
  };
}

/**
 * A state diagram of `count` states: every 20th holds the next nine, of which the first holds three
 * of the others. There are 1.3 transitions per state, between any two, one in 20 of them to itself,
 * and every other one with a label. There are no positions.
 */
export function largeStateDiagram(count: number, seed = 1): StateDiagram {
  const random = seededRandom(seed);

  const states: State[] = Array.from({ length: count }, (_, i) => {
    const at = i % 20;
    const parent = at >= 1 && at <= 9 ? i - at + (at >= 2 && at <= 4 ? 1 : 0) : undefined;
    return {
      id: `state-${i + 1}`,
      type: 'state',
      name: `State${i + 1}`,
      ...(parent === undefined ? {} : { parent: `state-${parent + 1}` }),
      ...(i % 3 === 0 ? { entry: `prepare ${i + 1}`, exit: 'clean up' } : {}),
    };
  });
  const transitions: Transition[] = Array.from({ length: Math.round(count * 1.3) }, (_, i) => {
    const from = i < count ? i : random(count);
    const to = i % 20 === 5 ? from : random(count);
    return {
      id: `transition-${i + 1}`,
      from: `state-${from + 1}`,
      to: `state-${to + 1}`,
      ...(i % 2 === 0 ? { trigger: `event ${i + 1}`, guard: 'ready' } : {}),
    };
  });

  return {
    kind: STATE_DIAGRAM_KIND,
    version: STATE_DIAGRAM_VERSION,
    name: `Large state diagram (${count} states)`,
    states,
    transitions,
  };
}

/**
 * An activity diagram of `count` nodes in blocks of ten: actions, a decision that leads on and past
 * one action, and two paths between two bars. There is one flow from each node to the next, two more
 * per block, and every third block leads back to its start. Guards are on the flows of the decisions.
 * There are no positions. With `lanes`, there are that many, and the nodes are in them in turn of
 * three, but every 20th is outside all.
 */
export function largeActivityDiagram(count: number, lanes = 0): ActivityDiagram {
  const nodes: ActivityNode[] = Array.from({ length: count }, (_, i): ActivityNode => {
    const id = `node-${i + 1}`;
    if (i === 0) return { id, type: 'initial' };
    if (i === count - 1) return { id, type: 'final' };
    const at = i % 10;
    if (at === 2) return { id, type: 'decision', name: `Ready ${i + 1}?` };
    if (at === 5 || at === 8) return { id, type: 'fork' };
    return { id, type: 'action', name: `Action ${i + 1}` };
  });

  const flows: ActivityFlow[] = [];
  const add = (from: number, to: number, guard?: string): void => {
    if (from >= count || to >= count) return;
    flows.push({
      id: `flow-${flows.length + 1}`,
      from: `node-${from + 1}`,
      to: `node-${to + 1}`,
      ...(guard === undefined ? {} : { guard }),
    });
  };
  for (let i = 0; i + 1 < count; i++) {
    // The second path of a fork starts at its bar, not at the end of the first.
    if (i % 10 !== 6) add(i, i + 1, i % 10 === 2 ? 'ready' : undefined);
  }
  for (let at = 0; at < count; at += 10) {
    add(at + 2, at + 4, 'else');
    add(at + 5, at + 7);
    add(at + 6, at + 8);
    if (at % 30 === 0) add(at + 9, at + 1);
  }

  return {
    kind: ACTIVITY_DIAGRAM_KIND,
    version: ACTIVITY_DIAGRAM_VERSION,
    name: `Large activity diagram (${count} nodes)`,
    ...(lanes === 0
      ? {}
      : {
          lanes: Array.from({ length: lanes }, (_, i) => ({
            id: `lane-${i + 1}`,
            name: `Lane ${i + 1}`,
          })),
        }),
    nodes:
      lanes === 0
        ? nodes
        : nodes.map((node, i) =>
            i % 20 === 19 ? node : { ...node, lane: `lane-${(Math.floor(i / 3) % lanes) + 1}` },
          ),
    flows,
  };
}

/**
 * A component diagram of `count` elements in blocks of ten: a package with six components, of which
 * the first holds two of the others, and three interfaces beside it. There are 1.3 relations per
 * element, of all kinds, every other one with a label. There are no positions.
 */
export function largeComponentDiagram(count: number, seed = 1): ComponentDiagram {
  const random = seededRandom(seed);
  const idOf = (i: number) => `element-${i + 1}`;

  const elements: ComponentElement[] = Array.from({ length: count }, (_, i): ComponentElement => {
    const at = i % 10;
    const id = idOf(i);
    if (at === 0) return { id, type: 'package', name: `Package${i + 1}` };
    if (at >= 7) return { id, type: 'interface', name: `Interface${i + 1}` };
    return {
      id,
      type: 'component',
      name: `Component${i + 1}`,
      parent: idOf(i - at + (at === 2 || at === 3 ? 1 : 0)),
      ...(at % 2 === 0 ? { stereotype: 'service' } : {}),
    };
  });
  const components = elements.filter(({ type }) => type === 'component');
  const interfaces = elements.filter(({ type }) => type === 'interface');
  const any = (list: readonly ComponentElement[]) => list[random(list.length)]!.id;
  const relations: ComponentRelation[] = Array.from(
    { length: Math.round(count * 1.3) },
    (_, i): ComponentRelation => {
      const kind = interfaces.length > 0 ? COMPONENT_RELATION_KINDS[i % 3]! : 'depends-on';
      return {
        id: `relation-${i + 1}`,
        kind,
        from: any(components),
        to: any(kind === 'depends-on' ? components : interfaces),
        ...(i % 2 === 0 ? { label: `uses ${i + 1}` } : {}),
      };
    },
  );

  return {
    kind: COMPONENT_DIAGRAM_KIND,
    version: COMPONENT_DIAGRAM_VERSION,
    name: `Large component diagram (${count} elements)`,
    elements,
    relations,
  };
}

/**
 * Blocks of ten elements: a system with six use cases, a use case outside of it and two actors. 1.3 relations per element: two of three are associations of an actor
 * with a use case, the others lead between use cases, every fifth is a generalization.
 */
export function largeUseCaseDiagram(count: number, seed = 1): UseCaseDiagram {
  const random = seededRandom(seed);
  const idOf = (i: number) => `element-${i + 1}`;

  const elements: UseCaseElement[] = Array.from({ length: count }, (_, i): UseCaseElement => {
    const at = i % 10;
    const id = idOf(i);
    if (at === 0) return { id, type: 'system', name: `System${i + 1}` };
    if (at >= 8) return { id, type: 'actor', name: `Actor${i + 1}` };
    return {
      id,
      type: 'use-case',
      name: `Do the thing number ${i + 1}`,
      ...(at < 7 ? { parent: idOf(i - at) } : {}),
    };
  });
  const useCases = elements.filter(({ type }) => type === 'use-case');
  const actors = elements.filter(({ type }) => type === 'actor');
  const any = (list: readonly UseCaseElement[]) => list[random(list.length)]!.id;
  const relations: UseCaseRelation[] = Array.from(
    { length: useCases.length > 0 ? Math.round(count * 1.3) : 0 },
    (_, i): UseCaseRelation => {
      const id = `relation-${i + 1}`;
      const label = i % 4 === 0 ? { label: `step ${i + 1}` } : {};
      if (actors.length > 0 && i % 3 !== 0) {
        return { id, kind: 'association', from: any(actors), to: any(useCases), ...label };
      }
      const kind = (['include', 'extend', 'include', 'extend', 'generalization'] as const)[i % 5]!;
      return { id, kind, from: any(useCases), to: any(useCases), ...label };
    },
  );

  return {
    kind: USE_CASE_DIAGRAM_KIND,
    version: USE_CASE_DIAGRAM_VERSION,
    name: `Large use case diagram (${count} elements)`,
    elements,
    relations,
  };
}

/**
 * A deployment diagram of `count` elements in blocks of ten: a node with two nodes in it, of which
 * the first holds four artifacts and the second two, and a node beside it. There are 1.3 relations
 * per element, half of them communication paths between nodes and half dependencies between
 * artifacts, every other one with a label. There are no positions.
 */
export function largeDeploymentDiagram(count: number, seed = 1): DeploymentDiagram {
  const random = seededRandom(seed);
  const idOf = (i: number) => `element-${i + 1}`;

  const elements: DeploymentElement[] = Array.from({ length: count }, (_, i): DeploymentElement => {
    const at = i % 10;
    const id = idOf(i);
    const node = (name: string, fields: Partial<DeploymentElement> = {}): DeploymentElement => ({
      id,
      type: 'node',
      name: `${name}${i + 1}`,
      ...fields,
    });
    if (at === 0) return node('Cluster', { stereotype: 'execution environment' });
    if (at === 1 || at === 6) return node('Server', { parent: idOf(i - at) });
    if (at === 9) return node('Database', { stereotype: 'device' });
    const parent = idOf(i - at + (at < 6 ? 1 : 6));
    return { id, type: 'artifact', name: `service${i + 1}.jar`, parent };
  });
  const nodes = elements.filter(({ type }) => type === 'node');
  const artifacts = elements.filter(({ type }) => type === 'artifact');
  const any = (list: readonly DeploymentElement[]) => list[random(list.length)]!.id;
  const relations: DeploymentRelation[] = Array.from(
    { length: Math.round(count * 1.3) },
    (_, i): DeploymentRelation => {
      const depends = i % 2 === 1 && artifacts.length > 0;
      const ends = depends ? artifacts : nodes;
      return {
        id: `relation-${i + 1}`,
        kind: depends ? 'depends-on' : 'communication-path',
        from: any(ends),
        to: any(ends),
        ...(i % 4 < 2 ? { label: `uses ${i + 1}` } : {}),
      };
    },
  );

  return {
    kind: DEPLOYMENT_DIAGRAM_KIND,
    version: DEPLOYMENT_DIAGRAM_VERSION,
    name: `Large deployment diagram (${count} elements)`,
    elements,
    relations,
  };
}
