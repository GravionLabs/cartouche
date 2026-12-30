import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { packageDir } from './pack';

// The exports of the package are a promise to its users: a name that goes, or a new one, is a change of this list.

/** The kinds the package opens and what it calls each in the names of its functions and types. */
const KINDS = [
  'Class',
  'Sequence',
  'State',
  'Activity',
  'Component',
  'UseCase',
  'Deployment',
  'Er',
  'C4',
];

const kindNames = KINDS.flatMap((kind) => {
  const prefix = kind === 'C4' ? 'c4' : kind.charAt(0).toLowerCase() + kind.slice(1);
  return [
    `${prefix}DiagramKind`,
    `parse${kind}Diagram`,
    `serialize${kind}Diagram`,
    `validate${kind}Diagram`,
    `layout${kind}Diagram`,
    `render${kind}DiagramMermaid`,
    `render${kind}DiagramMarkdown`,
  ];
});

const otherValues = [
  'flowchartKind',
  'layoutFlowchart',
  'parseFlowchart',
  'renderFlowchartMarkdown',
  'renderFlowchartMermaid',
  'renderFlowchartPlantUml',
  'serializeFlowchart',
  'validateFlowchart',
  'dataFlowDiagramKind',
  'layoutDataFlowDiagram',
  'parseDataFlowDiagram',
  'renderDataFlowDiagramMarkdown',
  'renderDataFlowDiagramMermaid',
  'renderDataFlowDiagramPlantUml',
  'serializeDataFlowDiagram',
  'validateDataFlowDiagram',
  'layoutMindMap',
  'mindMapKind',
  'parseMindMap',
  'renderMindMapMarkdown',
  'renderMindMapMermaid',
  'renderMindMapPlantUml',
  'serializeMindMap',
  'validateMindMap',
  'DiagramFormatError',
  'DiagramVersionError',
  'DiffError',
  'SEVERITIES',
  'createKindRegistry',
  'diffClassDiagrams',
  'diffDocuments',
  'diffSequenceDiagrams',
  'drawDocumentDiff',
  'formatPath',
  'kindRegistry',
  'lintDocument',
  'locatePath',
  'openDocument',
  'readDocumentKind',
  'renderActivityDiagramPlantUml',
  'renderC4DiagramPlantUml',
  'renderClassDiagramDiffSvg',
  'renderClassDiagramPlantUml',
  'renderErDiagramPlantUml',
  'renderUseCaseDiagramPlantUml',
  'renderComponentDiagramPlantUml',
  'renderDeploymentDiagramPlantUml',
  'renderSequenceDiagramDiffSvg',
  'renderSequenceDiagramPlantUml',
  'renderStateDiagramPlantUml',
];

const types = `
  DiagramDiff DiagramKind DiffOptions ElementChange FieldChange DiagramLayout DocumentPath ExportOptions Exporter
  Finding Imported Importer InputFile KindRegistry OpenedDocument OutputFile Point Rect Severity Size SourceRange
  SvgOptions DiffDrawing DiffInput DocumentDiff LocatedFinding

  Attribute Class ClassDiagram ClassDiagramLayout ClassFinding ClassFindingCode Method Multiplicity Navigability
  Package Relation RelationKind Visibility

  Activation Branch Fragment FragmentKind InteractionRef Lifeline Message MessageKind Note Participant ParticipantKind
  SequenceDiagram SequenceDiagramLayout SequenceEntry SequenceFinding SequenceFindingCode SequenceItem

  State StateDiagram StateDiagramLayout StateFinding StateFindingCode StateType Transition

  ActivityDiagram ActivityDiagramLayout ActivityFinding ActivityFindingCode ActivityFlow ActivityLane ActivityNode
  ActivityNodeType

  ComponentDiagram ComponentDiagramLayout ComponentElement ComponentElementType ComponentFinding ComponentFindingCode
  ComponentRelation ComponentRelationKind

  UseCaseDiagram UseCaseDiagramLayout UseCaseElement UseCaseElementType UseCaseFinding UseCaseFindingCode
  UseCaseRelation UseCaseRelationKind

  DeploymentDiagram DeploymentDiagramLayout DeploymentElement DeploymentElementType DeploymentFinding
  DeploymentFindingCode DeploymentRelation DeploymentRelationKind

  Cardinalities Cardinality Entity ErAttribute ErDiagram ErDiagramLayout ErFinding ErFindingCode Relationship

  C4Diagram C4DiagramLayout C4Element C4ElementType C4Finding C4FindingCode C4Legend C4LegendEntry C4Look C4Relation
  C4Shape

  MindMap MindMapFinding MindMapFindingCode MindMapLayout MindMapNode

  Flowchart FlowchartArrow FlowchartFinding FlowchartFindingCode FlowchartLayout FlowchartLine FlowchartLineStyle
  FlowchartNode FlowchartNodeType FlowchartShape

  DataFlow DataFlowDiagram DataFlowDiagramLayout DataFlowElement DataFlowElementType DataFlowFinding
  DataFlowFindingCode
`
  .trim()
  .split(/\s+/);

const values = [...kindNames, ...otherValues];

describe('the exports of the package', () => {
  it('has these functions and constants', async () => {
    const built = (await import(join(packageDir, 'dist/index.js'))) as object;
    expect(Object.keys(built).sort()).toEqual([...values].sort());
  });

  // Types are gone at run time, so they are read from the declarations.
  it('declares these names, types included', () => {
    const file = join(packageDir, 'dist/index.d.ts');
    const program = ts.createProgram([file], {
      module: ts.ModuleKind.NodeNext,
      moduleResolution: ts.ModuleResolutionKind.NodeNext,
      noEmit: true,
    });
    const checker = program.getTypeChecker();
    const module = checker.getSymbolAtLocation(program.getSourceFile(file)!)!;
    const names = checker.getExportsOfModule(module).map((symbol) => symbol.name);
    expect(names.sort()).toEqual([...values, ...types].sort());
  });
});
