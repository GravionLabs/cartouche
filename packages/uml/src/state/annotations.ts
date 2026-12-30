import { pseudostateOf } from './pseudostates';
import { namesOf, type NameOf } from '@gravionlabs/cartouche-drawing';
import type { AnnotationSupport } from '@gravionlabs/cartouche-format';
import type { StateDiagram } from './model';

/** The notes and frames of state diagrams, which may name states and transitions. */
export const stateDiagramAnnotations: AnnotationSupport<StateDiagram> = {
  list: ({ annotations = [] }) => annotations,
  replace(diagram, annotations) {
    if (annotations.length > 0) return { ...diagram, annotations };
    const { annotations: _, ...rest } = diagram;
    return rest;
  },
  targets: ({ states, transitions }) => [...states, ...transitions].map(({ id }) => id),
};

/** What the comments of the text exports call the elements that notes and frames name. */
export const stateDiagramNameOf = ({ states, transitions }: StateDiagram): NameOf =>
  namesOf(
    states.map((state) => {
      const noun = pseudostateOf(state)?.noun;
      return { id: state.id, name: state.name || (noun && `${noun} ${state.id}`) };
    }),
    transitions,
  );
