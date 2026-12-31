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
  'diffDocuments',
  'drawDocumentDiff',
  'kindRegistry',
  'lintDocument',
  'openDocument',
  'renderActivityDiagramPlantUml',
  'renderC4DiagramPlantUml',
  'renderClassDiagramPlantUml',
  'renderErDiagramPlantUml',
  'renderUseCaseDiagramPlantUml',
  'renderComponentDiagramPlantUml',
  'renderDeploymentDiagramPlantUml',
  'renderSequenceDiagramPlantUml',
  'renderStateDiagramPlantUml',
];

const types = `
  DiagramDiff DiagramKind DiffOptions ElementChange FieldChange DiagramLayout DocumentPath ExportOptions Exporter
  Finding Imported Importer InputFile KindRegistry LinkedFile OpenedDocument OutputFile Point Rect Severity Size SourceRange
  SvgOptions DiffDrawing DiffInput DocumentDiff LocatedFinding

  Attribute Class ClassDiagram ClassDiagramLayout ClassFinding ClassFindingCode Method Multiplicity Navigability
  Package Relation RelationKind Visibility

  Branch Fragment FragmentKind InteractionRef Message MessageKind Note Participant ParticipantKind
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

  C4Diagram C4DiagramLayout C4Element C4ElementType C4Finding C4FindingCode C4Relation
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

/** What the built declarations of one entry export. */
function declarations(entry: string) {
  const file = join(packageDir, `dist/${entry}.d.ts`);
  const program = ts.createProgram([file], {
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    noEmit: true,
  });
  const checker = program.getTypeChecker();
  const module = checker.getSymbolAtLocation(program.getSourceFile(file)!)!;
  const exported = checker.getExportsOfModule(module);
  return { checker, exported, names: exported.map((symbol) => symbol.name).sort() };
}

describe('the exports of the package', () => {
  it('has these functions and constants', async () => {
    const built = (await import(join(packageDir, 'dist/index.js'))) as object;
    expect(Object.keys(built).sort()).toEqual([...values].sort());
  });

  // Types are gone at run time, so they are read from the declarations.
  it('declares these names, types included', () => {
    expect(declarations('index').names).toEqual([...values, ...types].sort());
  });

  it.each([
    ['markdown-it', 'cartoucheMarkdownIt'],
    ['remark', 'remarkCartouche'],
  ])('declares only the plugin and its options in ./%s', (entry, plugin) => {
    expect(declarations(entry).names).toEqual(['SiteOptions', plugin]);
  });

  it('says that DiagramKind is there to be called and may get members', () => {
    const { checker, exported } = declarations('index');
    const alias = exported.find((symbol) => symbol.name === 'DiagramKind')!;
    const comment = ts.displayPartsToString(
      checker.getAliasedSymbol(alias).getDocumentationComment(checker),
    );
    expect(comment.replace(/\s+/g, ' ')).toContain(
      'It is there to be called, as `kindRegistry` gives it, not to be implemented outside Cartouche: a minor version may add members.',
    );
  });
});
