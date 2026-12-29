import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from '@angular/core';
import {
  changeUseCaseElement,
  changeUseCaseRelation,
  fitsUseCaseRelationEnd,
  USE_CASE_RELATION_KINDS,
  type UseCaseDiagram,
  type UseCaseElement,
  type UseCaseElementType,
  type UseCaseRelation,
  type UseCaseRelationKind,
} from '@gravionlabs/cartouche-uml';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { ColorSwatches } from '../../inspector/color-swatches';
import { InspectorFrame } from '../../inspector/inspector-frame';
import { InspectorSection } from '../../inspector/inspector-section';
import { SeveralColorSection } from '../../inspector/several-color-section';
import { type End, NestedInspector } from '../nested-inspector';
import { NestingSection } from '../nesting-section';
import { removeElements, renameElement, USE_CASE_NESTING } from './use-case-changes';
import { elementName, RELATION_TEXTS, TYPE_TEXTS } from './use-case-texts';

interface List {
  readonly title: string;
  readonly kind: UseCaseRelationKind;
  /** The ends the selected element may be at; an association is read in both directions. */
  readonly near: readonly End[];
}

/** The relations listed for an element. */
const LISTS: Readonly<Record<UseCaseElementType, readonly List[]>> = {
  actor: [{ title: 'Use cases', kind: 'association', near: ['from', 'to'] }],
  'use-case': [
    { title: 'Actors', kind: 'association', near: ['from', 'to'] },
    { title: 'Includes', kind: 'include', near: ['from'] },
    { title: 'Extends', kind: 'extend', near: ['from'] },
  ],
  system: [],
};

/** Tells the lists of stereotypes of several inspectors apart. */
let inspectors = 0;

/**
 * The fields of the selected element or relation, of several elements their color and system, and
 * else the name of the diagram.
 */
@Component({
  selector: 'cx-use-case-inspector',
  imports: [ColorSwatches, InspectorFrame, InspectorSection, NestingSection, SeveralColorSection],
  templateUrl: './use-case-inspector.html',
  styles: `
    /* Read by screen readers, not seen. */
    cx-use-case-inspector .announcement {
      position: absolute;
      width: 1px;
      height: 1px;
      margin: -1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    cx-use-case-inspector .entries {
      display: grid;
      gap: var(--h-space-1);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    cx-use-case-inspector .entries button {
      width: 100%;
      text-align: left;
      overflow-wrap: anywhere;
    }
  `,
  // The styles reach the frame.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UseCaseInspector {
  private readonly store = inject<DocumentStore<UseCaseDiagram>>(DocumentStore);
  protected readonly nested = new NestedInspector<UseCaseDiagram, UseCaseElement, UseCaseRelation>({
    store: this.store,
    selection: inject(Selection),
    kind: USE_CASE_NESTING,
    relations: ({ relations }) => relations,
    relationKinds: USE_CASE_RELATION_KINDS,
    relationTexts: RELATION_TEXTS,
    fitsEnd: (kind, _end, { type }) => fitsUseCaseRelationEnd(kind, type),
    changeElement: changeUseCaseElement,
    changeRelation: changeUseCaseRelation,
    rename: renameElement,
    remove: removeElements,
  });

  protected readonly types = TYPE_TEXTS;
  protected readonly elementName = elementName;
  protected readonly stereotypeList = `cx-use-case-stereotypes-${++inspectors}`;

  /** The use cases of the selected actor, or the actors of the use case and what it builds on. */
  protected readonly lists = computed(() => {
    const shown = this.nested.shown();
    if (shown.type !== 'element') return [];
    const { id, type } = shown.element;
    const { elements, relations } = this.store.model();
    const typeOf = (other: string) => elements.find((e) => e.id === other)?.type;
    return LISTS[type].map(({ title, kind, near }) => ({
      title,
      entries: relations
        .filter((r) => r.kind === kind)
        .flatMap((r) => {
          const end = near.find((side) => r[side] === id);
          if (!end) return [];
          const far = end === 'from' ? 'to' : 'from';
          // An association of a file between two of a kind is in neither list.
          if (kind === 'association' && typeOf(r[far]) === type) return [];
          return [this.nested.entryOf(r, far)];
        }),
    }));
  });

  /** Whether the ends can change places; not where that would close a circle. */
  protected readonly swappable = computed(() => {
    const shown = this.nested.shown();
    if (shown.type !== 'relation') return false;
    const { from, to } = shown.relation;
    return this.nested.fits({ from: to, to: from });
  });

  protected swap({ id, from, to }: UseCaseRelation): void {
    this.nested.setRelation(id, { from: to, to: from });
  }
}
