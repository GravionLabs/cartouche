// The kinds of this program: registered once, here (ADR 0001).

import { c4DiagramKind, type C4Diagram, layoutC4Diagram } from '@gravionlabs/cartouche-c4';
import {
  type DataFlowDiagram,
  dataFlowDiagramKind,
  layoutDataFlowDiagram,
} from '@gravionlabs/cartouche-dfd';
import {
  drawErRelationships,
  type ErDiagram,
  erDiagramViewKind,
  layoutErDiagram,
} from '@gravionlabs/cartouche-er';
import {
  type Flowchart,
  flowchartViewKind,
  layoutFlowchart,
} from '@gravionlabs/cartouche-flowchart';
import { createKindRegistry, type KindRegistry, type Point } from '@gravionlabs/cartouche-format';
import { mindMapViewKind } from '@gravionlabs/cartouche-mindmap';
import {
  type ActivityDiagram,
  activityDiagramKind,
  classDiagramViewKind,
  type ClassDiagram,
  type ComponentDiagram,
  componentDiagramKind,
  type DeploymentDiagram,
  deploymentDiagramViewKind,
  drawActivityFlows,
  drawClassRelations,
  drawComponentRelations,
  drawDeploymentRelations,
  drawStateTransitions,
  drawUseCaseRelations,
  layoutActivityDiagram,
  layoutClassDiagram,
  layoutComponentDiagram,
  layoutDeploymentDiagram,
  layoutStateDiagram,
  layoutUseCaseDiagram,
  sequenceDiagramViewKind,
  type StateDiagram,
  stateDiagramViewKind,
  type UseCaseDiagram,
  useCaseDiagramKind,
} from '@gravionlabs/cartouche-uml';

export const kindRegistry: KindRegistry = createKindRegistry([
  classDiagramViewKind,
  sequenceDiagramViewKind,
  stateDiagramViewKind,
  activityDiagramKind,
  componentDiagramKind,
  useCaseDiagramKind,
  deploymentDiagramViewKind,
  erDiagramViewKind,
  c4DiagramKind,
  mindMapViewKind,
  flowchartViewKind,
  dataFlowDiagramKind,
]);

/**
 * The elements that are drawn as a line, with that line: a rectangle of the layout says too little
 * about where to click them. The model was made by the kind of this id.
 */
export function drawnLines(kind: string, model: unknown): ReadonlyMap<string, readonly Point[]> {
  if (kind === classDiagramViewKind.id) {
    const diagram = model as ClassDiagram;
    const { relations } = drawClassRelations(diagram, layoutClassDiagram(diagram));
    return new Map(relations.map(({ relation, points }) => [relation.id, points]));
  }
  if (kind === stateDiagramViewKind.id) {
    const diagram = model as StateDiagram;
    const { transitions } = drawStateTransitions(diagram, layoutStateDiagram(diagram));
    return new Map(transitions.map(({ transition, points }) => [transition.id, points]));
  }
  if (kind === activityDiagramKind.id) {
    const diagram = model as ActivityDiagram;
    const { flows } = drawActivityFlows(diagram, layoutActivityDiagram(diagram));
    return new Map(flows.map(({ flow, points }) => [flow.id, points]));
  }
  if (kind === componentDiagramKind.id) {
    const diagram = model as ComponentDiagram;
    const { relations } = drawComponentRelations(diagram, layoutComponentDiagram(diagram));
    return new Map(relations.map(({ relation, points }) => [relation.id, points]));
  }
  if (kind === useCaseDiagramKind.id) {
    const diagram = model as UseCaseDiagram;
    const { relations } = drawUseCaseRelations(diagram, layoutUseCaseDiagram(diagram));
    return new Map(relations.map(({ relation, points }) => [relation.id, points]));
  }
  if (kind === deploymentDiagramViewKind.id) {
    const diagram = model as DeploymentDiagram;
    const { relations } = drawDeploymentRelations(diagram, layoutDeploymentDiagram(diagram));
    return new Map(relations.map(({ relation, points }) => [relation.id, points]));
  }
  if (kind === erDiagramViewKind.id) {
    const diagram = model as ErDiagram;
    const { relationships } = drawErRelationships(diagram, layoutErDiagram(diagram));
    return new Map(relationships.map(({ relationship, points }) => [relationship.id, points]));
  }
  if (kind === c4DiagramKind.id) {
    // The layout has the lines already.
    return layoutC4Diagram(model as C4Diagram).routes;
  }
  if (kind === flowchartViewKind.id) {
    return layoutFlowchart(model as Flowchart).routes;
  }
  if (kind === dataFlowDiagramKind.id) {
    return layoutDataFlowDiagram(model as DataFlowDiagram).routes;
  }
  return new Map();
}
