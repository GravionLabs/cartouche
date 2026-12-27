import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from '@angular/core';
import {
  changeDeploymentElement,
  changeDeploymentRelation,
  DEPLOYMENT_ELEMENT_TYPES,
  DEPLOYMENT_RELATION_KINDS,
  type DeploymentDiagram,
  type DeploymentElement,
  type DeploymentElementChanges,
  type DeploymentElementType,
  type DeploymentRelation,
  type DeploymentRelationChanges,
  type DeploymentRelationKind,
  fitsDeploymentRelationEnd,
} from '@gravionlabs/cartouche-uml';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { ColorSwatches } from '../../inspector/color-swatches';
import { InspectorFrame } from '../../inspector/inspector-frame';
import { InspectorSection } from '../../inspector/inspector-section';
import { announcer } from '../diagram-keys';
import { chosenParent, parentChoiceOf, parentOptionsOf } from '../nested-changes';
import { NestingSection } from '../nesting-section';
import { DEPLOYMENT_NESTING, removeElements, renameElement } from './deployment-changes';
import { elementName, RELATION_TEXTS, TYPE_TEXTS } from './deployment-texts';

// Material Icons (Apache 2.0): "schema", "crop_square", "trending_flat" and "select_all".
const ICONS = {
  diagram: 'M14 9v2h-3V9H8.5V7H11V1H4v6h2.5v2H4v6h2.5v2H4v6h7v-6H8.5v-2H11v-2h3v2h7V9z',
  element:
    'M18 4H6c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H6V6h12v12z',
  relation: 'M22 12l-4-4v3H3v2h15v3z',
  several:
    'M3 5h2V3c-1.1 0-2 .9-2 2zm0 8h2v-2H3v2zm4 8h2v-2H7v2zM3 9h2V7H3v2zm10-6h-2v2h2V3zm6 0v2h2c0-1.1-.9-2-2-2zM5 21v-2H3c0 1.1.9 2 2 2zm-2-4h2v-2H3v2zM9 3H7v2h2V3zm2 18h2v-2h-2v2zm8-8h2v-2h-2v2zm0 8c1.1 0 2-.9 2-2h-2v2zm0-12h2V7h-2v2zm0 8h2v-2h-2v2zm-4 4h2v-2h-2v2zm0-16h2V3h-2v2zM7 17h10V7H7v10zm2-8h6v6H9V9z',
} as const;

type End = 'from' | 'to';
const ENDS = [
  { end: 'from', text: 'From' },
  { end: 'to', text: 'To' },
] as const;

/** An element, type or kind to choose. */
interface Option<T extends string = string> {
  readonly id: T;
  readonly text: string;
  /** Shown, but not to be chosen: it does not fit. */
  readonly refused?: boolean;
}

/** A text as a field of one line holds it. */
const oneLine = (text: string): string => text.replace(/[\r\n]/g, '');

type Shown =
  | { readonly type: 'diagram'; readonly name: string }
  | { readonly type: 'element'; readonly element: DeploymentElement }
  | { readonly type: 'relation'; readonly relation: DeploymentRelation }
  | { readonly type: 'several'; readonly count: number };

/** Tells the lists of stereotypes of several inspectors apart. */
let inspectors = 0;

/**
 * The fields of the selected element or relation, and else the name of the diagram, which is edited
 * with its description in the card over the canvas; several elements can be put into a node. Each
 * selection can be deleted.
 */
@Component({
  selector: 'cx-deployment-inspector',
  imports: [ColorSwatches, InspectorFrame, InspectorSection, NestingSection],
  templateUrl: './deployment-inspector.html',
  styles: `
    /* Read by screen readers, not seen. */
    cx-deployment-inspector .announcement {
      position: absolute;
      width: 1px;
      height: 1px;
      margin: -1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  `,
  // The styles of the fields reach the frame.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeploymentInspector {
  private readonly store = inject<DocumentStore<DeploymentDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);

  protected readonly icons = ICONS;
  protected readonly types = TYPE_TEXTS;
  protected readonly elementName = elementName;
  protected readonly ends = ENDS;
  protected readonly stereotypeList = `cx-deployment-stereotypes-${++inspectors}`;

  protected readonly shown = computed<Shown>(() => {
    const { name, elements, relations } = this.store.model();
    const found = this.selection.ids().flatMap((id): Shown[] => {
      const element = elements.find((e) => e.id === id);
      if (element) return [{ type: 'element', element }];
      const relation = relations.find((r) => r.id === id);
      return relation ? [{ type: 'relation', relation }] : [];
    });
    if (found.length > 1) return { type: 'several', count: found.length };
    return found[0] ?? { type: 'diagram', name };
  });

  /** What is shown, as a list: another element gets fields of its own. */
  protected readonly key = computed(() => {
    const shown = this.shown();
    if (shown.type === 'element') return [shown.element.id];
    return [shown.type === 'relation' ? shown.relation.id : shown.type];
  });

  /** The stereotypes of the diagram, offered while one is typed. */
  protected readonly stereotypes = computed(() =>
    [
      ...new Set(
        this.store.model().elements.flatMap(({ stereotype }) => (stereotype ? [stereotype] : [])),
      ),
    ].sort((a, b) => a.localeCompare(b)),
  );

  /** The types for the selected element; one it cannot become is not to be chosen. */
  protected readonly typeOptions = computed<readonly Option<DeploymentElementType>[]>(() => {
    const shown = this.shown();
    if (shown.type !== 'element') return [];
    const { id, type } = shown.element;
    const model = this.store.model();
    return DEPLOYMENT_ELEMENT_TYPES.map((to) => ({
      id: to,
      text: TYPE_TEXTS[to],
      refused: to !== type && changeDeploymentElement(model, id, { type: to }) === model,
    }));
  });

  /** How each element is called in lists; with its id when the name is not enough. */
  private readonly titles = computed<ReadonlyMap<string, string>>(() => {
    const { elements } = this.store.model();
    const count = new Map<string, number>();
    for (const e of elements) count.set(elementName(e), (count.get(elementName(e)) ?? 0) + 1);
    return new Map(
      elements.map((e) => {
        const name = elementName(e);
        return [e.id, count.get(name)! > 1 ? `${name} (${e.id})` : name];
      }),
    );
  });

  /** The elements each end of the selected relation can be at. */
  protected readonly endElements = computed<Readonly<Record<End, readonly Option[]>>>(() => {
    const shown = this.shown();
    if (shown.type !== 'relation') return { from: [], to: [] };
    const { relation } = shown;
    const { elements } = this.store.model();
    const at = (end: End): readonly Option[] => {
      const chosen = relation[end];
      const options: Option[] = elements
        .filter(({ id, type }) =>
          id === chosen ? fitsDeploymentRelationEnd(relation.kind, type) : this.fits({ [end]: id }),
        )
        .map(({ id }) => ({ id, text: this.nameOf(id) }));
      return options.some(({ id }) => id === chosen)
        ? options
        : [...options, { id: chosen, text: this.nameOf(chosen), refused: true }];
    };
    return { from: at('from'), to: at('to') };
  });

  /** The kinds that fit both ends of the selected relation. */
  protected readonly kinds = computed<readonly Option<DeploymentRelationKind>[]>(() => {
    const shown = this.shown();
    if (shown.type !== 'relation') return [];
    return DEPLOYMENT_RELATION_KINDS.filter(
      (kind) => kind === shown.relation.kind || this.fits({ kind }),
    ).map((id) => ({ id, text: RELATION_TEXTS[id] }));
  });

  /** Whether the selected relation accepts the change. */
  private fits(changes: DeploymentRelationChanges): boolean {
    const shown = this.shown();
    if (shown.type !== 'relation') return false;
    const model = this.store.model();
    return changeDeploymentRelation(model, shown.relation.id, changes) !== model;
  }

  /** Where the selected elements can be put, as without a pointer on the canvas. */
  protected readonly choice = computed(() =>
    parentChoiceOf(DEPLOYMENT_NESTING, this.store.model(), this.selection.ids()),
  );

  /** The options for the one selected element. */
  protected readonly parents = computed(() => {
    const shown = this.shown();
    const parent = shown.type === 'element' ? shown.element.parent : undefined;
    return parentOptionsOf(DEPLOYMENT_NESTING, this.store.model(), this.choice(), parent);
  });

  private readonly spoken = announcer();
  protected readonly announcement = this.spoken.announcement;

  protected move(to: string): void {
    const ids = this.selection.ids();
    let message: string | undefined;
    this.store.apply((model) => {
      const result = chosenParent(DEPLOYMENT_NESTING, model, ids, to);
      message = result.message;
      return result.diagram;
    });
    if (message && !this.store.locked()) this.spoken.announce(message);
  }

  protected nameOf(id: string): string {
    return this.titles().get(id) ?? id;
  }

  protected relationKind({ kind }: DeploymentRelation): string {
    return RELATION_TEXTS[kind];
  }

  // A field of one line drops the line breaks of its text. Saving with the keyboard commits also a
  // field nobody typed in, which must not change the model.

  /** A name that was emptied comes back. */
  protected setName(id: string, field: HTMLInputElement): void {
    const name = () => this.store.model().elements.find((e) => e.id === id)?.name ?? '';
    if (field.value === oneLine(name())) return;
    this.store.apply((model) => renameElement(model, id, field.value));
    field.value = oneLine(name());
  }

  protected setText(
    element: DeploymentElement,
    part: 'stereotype' | 'description',
    value: string,
  ): void {
    const stored = element[part] ?? '';
    if (value === (part === 'stereotype' ? oneLine(stored) : stored)) return;
    this.setElement(element.id, { [part]: value.trim() });
  }

  protected setElement(id: string, changes: DeploymentElementChanges): void {
    this.store.apply((model) => changeDeploymentElement(model, id, changes));
  }

  /** What the new type cannot have is removed with the change, which a screen reader is told. */
  protected setType(element: DeploymentElement, value: string): void {
    const type = value as DeploymentElementType;
    const before = this.store.model();
    this.setElement(element.id, { type });
    const after = this.store.model();
    if (after === before) return;
    const relations = before.relations.length - after.relations.length;
    const removed = [
      ...(element.stereotype && type !== 'node' ? ['its stereotype'] : []),
      ...(relations ? [relations === 1 ? '1 relation' : `${relations} relations`] : []),
    ];
    if (removed.length) {
      this.spoken.announce(
        `${elementName(element)} changed to ${TYPE_TEXTS[type].toLowerCase()}, removed ${removed.join(' and ')}`,
      );
    }
  }

  protected setRelation(id: string, changes: DeploymentRelationChanges): void {
    this.store.apply((model) => changeDeploymentRelation(model, id, changes));
  }

  protected setEnd(id: string, end: End, elementId: string): void {
    this.setRelation(id, { [end]: elementId });
  }

  protected setKind(id: string, kind: string): void {
    this.setRelation(id, { kind: kind as DeploymentRelationKind });
  }

  protected setLabel(relation: DeploymentRelation, value: string): void {
    if (value === oneLine(relation.label ?? '')) return;
    this.setRelation(relation.id, { label: value.trim() });
  }

  protected remove(): void {
    const ids = this.selection.ids();
    this.store.apply((model) => removeElements(model, ids));
    this.selection.clear();
  }

  protected close(): void {
    this.selection.clear();
  }
}
