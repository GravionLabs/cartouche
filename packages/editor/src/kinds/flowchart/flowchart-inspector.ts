import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import {
  type Flowchart,
  FLOWCHART_ARROWS,
  FLOWCHART_LINE_STYLES,
  FLOWCHART_SHAPES,
  type FlowchartLine,
  type FlowchartLineChanges,
  type FlowchartNode,
  type FlowchartNodeChanges,
  shapeOf,
} from '@gravionlabs/cartouche-flowchart';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { ColorSwatches } from '../../inspector/color-swatches';
import { commonValue, type CommonValue } from '../../inspector/common-value';
import { InspectorFrame } from '../../inspector/inspector-frame';
import { InspectorSection } from '../../inspector/inspector-section';
import { SeveralColorSection } from '../../inspector/several-color-section';
import { NestedInspector } from '../nested-inspector';
import { NestingSection } from '../nesting-section';
import {
  changeLines,
  changeNodes,
  FLOWCHART_NESTING,
  groupsAmong,
  removeElements,
  renameNode,
} from './flowchart-changes';
import { FlowchartSpeech } from './flowchart-speech';
import { nodeName, SHAPE_TEXTS } from './flowchart-texts';

const SHAPES = FLOWCHART_SHAPES.map((id) => ({ id, text: SHAPE_TEXTS[id] }));

/** `solid` and `end` stand for no value in the file. */
const STYLE_TEXTS = { solid: 'Solid', dotted: 'Dotted', thick: 'Thick' } as const;
const STYLES = (['solid', ...FLOWCHART_LINE_STYLES] as const).map((id) => ({
  id,
  text: STYLE_TEXTS[id],
}));
const ARROW_TEXTS = { end: 'At the end', both: 'At both ends', none: 'None' } as const;
const ARROWS = (['end', ...FLOWCHART_ARROWS] as const).map((id) => ({
  id,
  text: ARROW_TEXTS[id],
}));

/** A text as a text area holds it. */
const asTyped = (text: string | undefined): string => (text ?? '').replace(/\r\n?/g, '\n');

/**
 * The fields of the selected nodes and lines, one or several, and else the name of the diagram.
 */
@Component({
  selector: 'cx-flowchart-inspector',
  imports: [
    ColorSwatches,
    InspectorFrame,
    InspectorSection,
    NestingSection,
    NgTemplateOutlet,
    SeveralColorSection,
  ],
  templateUrl: './flowchart-inspector.html',
  styles: `
    /* Read by screen readers, not seen. */
    cx-flowchart-inspector .announcement {
      position: absolute;
      width: 1px;
      height: 1px;
      margin: -1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  `,
  // The styles reach the frame.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FlowchartInspector {
  private readonly store = inject<DocumentStore<Flowchart>>(DocumentStore);
  private readonly selection = inject(Selection);
  protected readonly speech = inject(FlowchartSpeech);
  protected readonly nested = new NestedInspector<Flowchart, FlowchartNode, FlowchartLine>({
    store: this.store,
    selection: this.selection,
    kind: FLOWCHART_NESTING,
    relations: ({ lines }) => lines,
    // A line has no kind, and its ends are moved on the canvas.
    relationKinds: [],
    relationTexts: {},
    fitsEnd: () => false,
    changeElement: (model, id, fields) => changeNodes(model, [id], fields),
    changeRelation: (model) => model,
    rename: renameNode,
    remove: removeElements,
  });

  protected readonly shapes = SHAPES;
  protected readonly styleOptions = STYLES;
  protected readonly arrows = ARROWS;
  protected readonly nodeName = nodeName;
  protected readonly shapeOf = shapeOf;

  /** The selected nodes and groups. */
  protected readonly nodes = computed(() => {
    const ids = new Set(this.selection.ids());
    return this.store.model().nodes.filter(({ id }) => ids.has(id));
  });

  /** Those of them that have a shape: all but groups. */
  private readonly shaped = computed(() => this.nodes().filter(({ type }) => type === 'node'));

  protected readonly lines = computed(() => {
    const ids = new Set(this.selection.ids());
    return this.store.model().lines.filter(({ id }) => ids.has(id));
  });

  protected readonly hasGroup = computed(
    () => groupsAmong(this.store.model(), this.selection.ids()).length > 0,
  );

  protected readonly nodeText = computed(() => commonValue(this.nodes(), (n) => asTyped(n.text)));
  protected readonly shape = computed(() => commonValue(this.shaped(), shapeOf));
  protected readonly lineText = computed(() => commonValue(this.lines(), (l) => asTyped(l.text)));
  protected readonly lineStyle = computed(() =>
    commonValue(this.lines(), (l) => l.style ?? 'solid'),
  );
  protected readonly arrow = computed(() => commonValue(this.lines(), (l) => l.arrow ?? 'end'));

  protected ungroup(): void {
    this.speech.ungroup(this.selection.ids());
  }

  protected group(): void {
    this.speech.group(this.selection.ids());
  }

  // Saving with the keyboard commits also a field nobody typed in, which must not change the model.

  /** A node needs a text: a field that was emptied gets it back. */
  protected setNodeText(common: CommonValue<string>, field: HTMLTextAreaElement): void {
    const before = common.value ?? '';
    if (field.value === before) return;
    const text = field.value.trim();
    if (!text) {
      field.value = before;
      return;
    }
    this.setNodes({ text });
  }

  /** An empty text removes that of the lines. */
  protected setLineText(common: CommonValue<string>, field: HTMLTextAreaElement): void {
    if (field.value === (common.value ?? '')) return;
    this.setLines({ text: field.value.trim() });
  }

  /** `value` is the id of one of the shapes. */
  protected setShape(value: string): void {
    this.setNodes({ shape: value as FlowchartNodeChanges['shape'] }, this.shaped());
  }

  protected setStyle(value: string): void {
    const style = value === 'solid' ? undefined : (value as FlowchartLine['style']);
    this.setLines({ style });
  }

  protected setArrow(value: string): void {
    const arrow = value === 'end' ? undefined : (value as FlowchartLine['arrow']);
    this.setLines({ arrow });
  }

  private setNodes(changes: FlowchartNodeChanges, nodes = this.nodes()): void {
    const ids = nodes.map(({ id }) => id);
    this.store.apply((model) => changeNodes(model, ids, changes));
  }

  private setLines(changes: FlowchartLineChanges): void {
    const ids = this.lines().map(({ id }) => id);
    this.store.apply((model) => changeLines(model, ids, changes));
  }
}
