import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from '@angular/core';
import type { NodeColor } from '@gravionlabs/cartouche-format';
import { changeNode, type MindMap, type MindMapNode } from '@gravionlabs/cartouche-mindmap';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { ColorSwatches } from '../../inspector/color-swatches';
import { commonValue } from '../../inspector/common-value';
import { InspectorFrame } from '../../inspector/inspector-frame';
import { InspectorSection } from '../../inspector/inspector-section';
import { SeveralColorSection } from '../../inspector/several-color-section';
import { diagramDetails } from '../diagram-details';
import { findTopic, renameTopic } from './mindmap-changes';
import { MindMapSpeech } from './mindmap-speech';

// Material Icons (Apache 2.0): "schema", "crop_square" and "select_all".
const ICONS = {
  diagram: 'M14 9v2h-3V9H8.5V7H11V1H4v6h2.5v2H4v6h2.5v2H4v6h7v-6H8.5v-2H11v-2h3v2h7V9z',
  topic:
    'M18 4H6c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H6V6h12v12z',
  several:
    'M3 5h2V3c-1.1 0-2 .9-2 2zm0 8h2v-2H3v2zm4 8h2v-2H7v2zM3 9h2V7H3v2zm10-6h-2v2h2V3zm6 0v2h2c0-1.1-.9-2-2-2zM5 21v-2H3c0 1.1.9 2 2 2zm-2-4h2v-2H3v2zM9 3H7v2h2V3zm2 18h2v-2h-2v2zm8-8h2v-2h-2v2zm0 8c1.1 0 2-.9 2-2h-2v2zm0-12h2V7h-2v2zm0 8h2v-2h-2v2zm-4 4h2v-2h-2v2zm0-16h2V3h-2v2zM7 17h10V7H7v10zm2-8h6v6H9V9z',
} as const;

type Shown =
  | { readonly type: 'diagram' }
  | { readonly type: 'topic'; readonly node: MindMapNode; readonly root: boolean }
  | { readonly type: 'several'; readonly nodes: readonly MindMapNode[] };

/**
 * The text and color of the selected node, of several nodes their color, and else the name and
 * description of the mind map.
 */
@Component({
  selector: 'cx-mindmap-inspector',
  imports: [ColorSwatches, InspectorFrame, InspectorSection, SeveralColorSection],
  templateUrl: './mindmap-inspector.html',
  // The styles reach the frame; every rule starts with `cx-mindmap-inspector`.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MindMapInspector {
  private readonly store = inject<DocumentStore<MindMap>>(DocumentStore);
  private readonly selection = inject(Selection);
  private readonly speech = inject(MindMapSpeech);

  protected readonly icons = ICONS;
  protected readonly details = diagramDetails();

  protected readonly shown = computed<Shown>(() => {
    const model = this.store.model();
    const nodes = this.selection.ids().flatMap((id) => findTopic(model, id) ?? []);
    if (nodes.length > 1) return { type: 'several', nodes };
    const [node] = nodes;
    return node ? { type: 'topic', node, root: node === model.root } : { type: 'diagram' };
  });

  /** What is shown, as a list: another node gets fields of its own. */
  protected readonly key = computed(() => {
    const shown = this.shown();
    return [shown.type === 'topic' ? shown.node.id : shown.type];
  });

  protected readonly severalColor = computed(() => {
    const shown = this.shown();
    return commonValue(shown.type === 'several' ? shown.nodes : [], ({ color }) => color);
  });

  protected nameOf(id: string): string {
    return this.speech.nameOf(id);
  }

  // A field that was emptied although it is needed, gets its value back: the model does not change,
  // so the binding would not.

  protected setText(id: string, field: HTMLTextAreaElement): void {
    this.store.apply((model) => renameTopic(model, id, field.value));
    field.value = findTopic(this.store.model(), id)?.text ?? '';
  }

  protected setColor(id: string, color: NodeColor | undefined): void {
    this.store.apply((model) => changeNode(model, id, { color }));
  }

  /** Colors all of them, as one undo step. */
  protected setColors(color: NodeColor | undefined): void {
    const ids = this.selection.ids();
    this.store.apply((model) => ids.reduce((next, id) => changeNode(next, id, { color }), model));
  }

  protected setName(field: HTMLInputElement): void {
    this.details.setName(field.value);
    field.value = this.details.name();
  }

  protected remove(): void {
    this.speech.remove(this.selection.ids());
  }

  protected close(): void {
    this.selection.clear();
  }
}
