import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from '@angular/core';
import {
  DATA_FLOW_ELEMENT_TYPES,
  type DataFlow,
  type DataFlowDiagram,
  type DataFlowElement,
  type DataFlowElementType,
  mayFlow,
} from '@gravionlabs/cartouche-dfd';
import { DIRECTIONS, type Direction, type Spacing, SPACINGS } from '@gravionlabs/cartouche-format';
import { CanvasControls } from '../../canvas/canvas-controls';
import { ViewMode } from '../../canvas/view-mode';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { ColorSwatches } from '../../inspector/color-swatches';
import { InspectorFrame } from '../../inspector/inspector-frame';
import { InspectorSection } from '../../inspector/inspector-section';
import { SeveralColorSection } from '../../inspector/several-color-section';
import { diagramDetails } from '../diagram-details';
import { NestedInspector } from '../nested-inspector';
import { NestingSection } from '../nesting-section';
import {
  changeElement,
  changeFlow,
  crossedBy,
  DFD_NESTING,
  keepsType,
  removeElements,
  renameElement,
  setDirection,
  setSpacing,
} from './dfd-changes';
import { DIRECTION_TEXTS, elementName, SPACING_TEXTS, TYPE_TEXTS } from './dfd-texts';

/** Tells the hints of several inspectors apart. */
let inspectors = 0;

/** A text as a field of one line holds it. */
const oneLine = (text: string): string => text.replace(/[\r\n]/g, '');

/**
 * The fields of the selected element or flow, and else those of the diagram; several elements can be
 * colored and put into a trust boundary. In view mode and while the document is locked the values
 * are only shown.
 */
@Component({
  selector: 'cx-dfd-inspector',
  imports: [ColorSwatches, InspectorFrame, InspectorSection, NestingSection, SeveralColorSection],
  templateUrl: './dfd-inspector.html',
  styles: `
    cx-dfd-inspector fieldset {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--h-space-3);
      min-width: 0;
      margin: 0;
      padding: 0;
      border: 0;
    }
    cx-dfd-inspector .entries {
      display: grid;
      gap: var(--h-space-1);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    cx-dfd-inspector .entries button {
      width: 100%;
      text-align: left;
      overflow-wrap: anywhere;
    }
    /* Read by screen readers, not seen. */
    cx-dfd-inspector .announcement {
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
export class DfdInspector {
  private readonly store = inject<DocumentStore<DataFlowDiagram>>(DocumentStore);
  private readonly controls = inject(CanvasControls, { optional: true });
  private readonly viewMode = inject(ViewMode);
  protected readonly readOnly = computed(() => this.viewMode.on() || this.store.locked());
  protected readonly nested = new NestedInspector<DataFlowDiagram, DataFlowElement, DataFlow>({
    store: this.store,
    selection: inject(Selection),
    kind: DFD_NESTING,
    relations: ({ flows }) => flows,
    // Flows are of one kind only.
    relationKinds: [],
    relationTexts: {},
    fitsEnd: (_, _end, { type }) => mayFlow(type),
    changeElement,
    changeRelation: changeFlow,
    rename: renameElement,
    remove: removeElements,
  });

  protected readonly details = diagramDetails();
  protected readonly types = TYPE_TEXTS;
  protected readonly typeOptions = DATA_FLOW_ELEMENT_TYPES;
  protected readonly elementName = elementName;
  protected readonly directions = DIRECTIONS;
  protected readonly directionTexts = DIRECTION_TEXTS;
  protected readonly spacings = SPACINGS;
  protected readonly spacingTexts = SPACING_TEXTS;
  protected readonly typeHint = `cx-dfd-type-hint-${++inspectors}`;

  protected readonly direction = computed(() => this.store.model().direction ?? 'top-bottom');
  protected readonly spacing = computed(() => this.store.model().spacing ?? 'normal');

  protected readonly keepsType = computed(() => {
    const shown = this.nested.shown();
    return shown.type === 'element' && keepsType(this.store.model(), shown.element);
  });

  /** The trust boundaries the selected flow crosses, as they are listed. */
  protected readonly crossed = computed(() => {
    const shown = this.nested.shown();
    if (shown.type !== 'relation') return [];
    return crossedBy(this.store.model(), shown.relation.id).map(({ id }) => ({
      id,
      text: this.nested.nameOf(id),
    }));
  });

  /** A change to a boundary takes the flows of the element along: that is said. */
  protected setType(id: string, type: string): void {
    const flows = () => this.store.model().flows.length;
    const before = flows();
    this.store.apply((model) => changeElement(model, id, { type: type as DataFlowElementType }));
    const removed = before - flows();
    if (removed > 0) {
      this.nested.announce(removed === 1 ? '1 flow removed' : `${removed} flows removed`);
    }
  }

  protected setFlowText(id: string, part: 'text' | 'protocol', field: HTMLInputElement): void {
    const stored = () => oneLine(this.store.model().flows.find((f) => f.id === id)?.[part] ?? '');
    if (field.value === stored()) return;
    this.store.apply((model) => changeFlow(model, id, { [part]: field.value.trim() }));
    field.value = stored();
  }

  /** An emptied name comes back. */
  protected setDiagramName(field: HTMLInputElement): void {
    if (field.value === oneLine(this.details.name())) return;
    this.details.setName(field.value);
    field.value = oneLine(this.details.name());
  }

  protected setDiagramDescription(field: HTMLTextAreaElement): void {
    if (field.value === this.details.description()) return;
    this.details.setDescription(field.value);
    field.value = this.details.description();
  }

  /** As from the layout menu, the whole diagram is in view after it is arranged anew. */
  protected setDirection(direction: string): void {
    this.arrange((model) => setDirection(model, direction as Direction));
  }

  protected setSpacing(spacing: string): void {
    this.arrange((model) => setSpacing(model, spacing as Spacing));
  }

  private arrange(change: (model: DataFlowDiagram) => DataFlowDiagram): void {
    const before = this.store.model();
    this.store.apply(change);
    if (this.store.model() !== before) this.controls?.canvas()?.fitWhenDrawn();
  }
}
