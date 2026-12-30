declare const id: string;

export const equal = id === 'class-diagram'; // concrete kind
export const unequal = 'sequence-diagram' !== id; // concrete kind
export const template = id === `class-diagram`; // concrete kind
export const listed = ['sequence-diagram'].includes(id); // concrete kind
export function choose(): boolean {
  switch (id) {
    case 'class-diagram': // concrete kind
      return true;
    default:
      return false;
  }
}

export const other = id === 'class-diagrams';
export const file = './class-diagram';
export const state = 'state-diagram'; // concrete kind
export const activity = 'activity-diagram'; // concrete kind
export const component = 'component-diagram'; // concrete kind
export const useCase = 'use-case-diagram'; // concrete kind
export const deployment = 'deployment-diagram'; // concrete kind
export const c4 = 'c4-diagram'; // concrete kind
export const mindMap = 'mindmap'; // concrete kind
export const flowchart = 'flowchart'; // concrete kind
export const dataFlow = 'data-flow-diagram'; // concrete kind
