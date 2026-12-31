import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { packageDir } from './pack';
import { programSection } from './readme';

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

/** The types that are the same for all kinds. */
const sharedTypes = words(`
  DiagramDiff DiagramKind DiffOptions ElementChange FieldChange DiagramLayout DocumentPath ExportOptions Exporter
  Finding Imported Importer InputFile KindRegistry LinkedFile OpenedDocument OutputFile Point Rect Severity Size SourceRange
  SvgOptions DiffDrawing DiffInput DocumentDiff LocatedFinding
`);

/** The types of a model. Each starts with its kind. */
const modelTypes = words(`
  ClassAttribute ClassNode ClassDiagram ClassDiagramLayout ClassFinding ClassFindingCode ClassMethod ClassMultiplicity ClassNavigability
  ClassPackage ClassRelation ClassRelationKind ClassVisibility

  SequenceBranch SequenceFragment SequenceFragmentKind SequenceInteractionRef SequenceMessage SequenceMessageKind SequenceNote SequenceParticipant SequenceParticipantKind
  SequenceDiagram SequenceDiagramLayout SequenceEntry SequenceFinding SequenceFindingCode SequenceItem

  StateNode StateDiagram StateDiagramLayout StateFinding StateFindingCode StateType StateTransition

  ActivityDiagram ActivityDiagramLayout ActivityFinding ActivityFindingCode ActivityFlow ActivityLane ActivityNode
  ActivityNodeType

  ComponentDiagram ComponentDiagramLayout ComponentElement ComponentElementType ComponentFinding ComponentFindingCode
  ComponentRelation ComponentRelationKind

  UseCaseDiagram UseCaseDiagramLayout UseCaseElement UseCaseElementType UseCaseFinding UseCaseFindingCode
  UseCaseRelation UseCaseRelationKind

  DeploymentDiagram DeploymentDiagramLayout DeploymentElement DeploymentElementType DeploymentFinding
  DeploymentFindingCode DeploymentRelation DeploymentRelationKind

  ErCardinalities ErCardinality ErEntity ErAttribute ErDiagram ErDiagramLayout ErFinding ErFindingCode ErRelationship

  C4Diagram C4DiagramLayout C4Element C4ElementType C4Finding C4FindingCode C4Relation
  C4Shape

  MindMap MindMapFinding MindMapFindingCode MindMapLayout MindMapNode

  Flowchart FlowchartArrow FlowchartFinding FlowchartFindingCode FlowchartLayout FlowchartLine FlowchartLineStyle
  FlowchartNode FlowchartNodeType FlowchartShape

  DataFlow DataFlowDiagram DataFlowDiagramLayout DataFlowElement DataFlowElementType DataFlowFinding
  DataFlowFindingCode
`);

const types = [...sharedTypes, ...modelTypes];

function words(list: string): string[] {
  return list.trim().split(/\s+/);
}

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

  it('has every function and constant named in the README', async () => {
    const built = (await import(join(packageDir, 'dist/index.js'))) as object;
    const section = programSection(readFileSync(join(packageDir, 'README.md'), 'utf8'));
    // A name stands in code marks, a call of it with its parameters.
    const missing = Object.keys(built).filter(
      (name) => !new RegExp(`\`${name}[\`(]`).test(section),
    );
    expect(missing).toEqual([]);
  });

  // Types are gone at run time, so they are read from the declarations.
  it('declares these names, types included', () => {
    expect(declarations('index').names).toEqual([...values, ...types].sort());
  });

  // Every exported type that is not one for all kinds is one of a model, so a new one cannot come without its kind.
  it('starts each type of a model with its kind', () => {
    const { checker, exported } = declarations('index');
    const ofModels = exported
      .filter((symbol) => {
        const target =
          symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
        return !(target.flags & ts.SymbolFlags.Value);
      })
      .map((symbol) => symbol.name)
      .filter((name) => !sharedTypes.includes(name));
    // The model of a mind map and of a flowchart is named as its kind, and so is a flow of a data flow diagram.
    const kind = new RegExp(
      `^((${[...KINDS, 'MindMap', 'Flowchart', 'DataFlow'].join('|')})[A-Z]|(MindMap|Flowchart|DataFlow)$)`,
    );
    expect(ofModels.length).toBeGreaterThan(0);
    expect(ofModels.filter((name) => !kind.test(name))).toEqual([]);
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
