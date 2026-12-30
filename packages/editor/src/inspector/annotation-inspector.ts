import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  type Signal,
  untracked,
} from '@angular/core';
import type {
  Annotation,
  FrameAnnotation,
  NodeColor,
  NoteAnnotation,
} from '@gravionlabs/cartouche-format';
// A single file: the package as a whole brings YAML and the layout into the first bundle.
import {
  type AnnotationChanges,
  changeAnnotation,
} from '@gravionlabs/cartouche-format/annotation-edits';
import { CanvasControls } from '../canvas/canvas-controls';
import { ViewMode } from '../canvas/view-mode';
import { deleteWithAnnotations, FRAME_ICON, NOTE_ICON } from '../documents/annotation-commands';
import { DocumentStore } from '../documents/document-store';
import type { SearchableElement } from '../documents/editor-kind';
import { Selection } from '../documents/view-state';
import { Icon } from '../shell/icon';
import { ColorSwatches } from './color-swatches';
import { commonValue } from './common-value';
import { InspectorFrame } from './inspector-frame';
import { InspectorSection } from './inspector-section';
import { SeveralColorSection } from './several-color-section';

// Material Icons (Apache 2.0): "select_all".
const SEVERAL_ICON =
  'M3 5h2V3c-1.1 0-2 .9-2 2zm0 8h2v-2H3v2zm4 8h2v-2H7v2zM3 9h2V7H3v2zm10-6h-2v2h2V3zm6 0v2h2c0-1.1-.9-2-2-2zM5 21v-2H3c0 1.1.9 2 2 2zm-2-4h2v-2H3v2zM9 3H7v2h2V3zm2 18h2v-2h-2v2zm8-8h2v-2h-2v2zm0 8c1.1 0 2-.9 2-2h-2v2zm0-12h2V7h-2v2zm0 8h2v-2h-2v2zm-4 4h2v-2h-2v2zm0-16h2V3h-2v2zM7 17h10V7H7v10zm2-8h6v6H9V9z';

interface Named {
  readonly id: string;
  readonly name: string;
}

type Shown =
  | { readonly type: 'note'; readonly note: NoteAnnotation }
  | { readonly type: 'frame'; readonly frame: FrameAnnotation }
  | { readonly type: 'several'; readonly count: number };

/** A text as a text area holds it. */
const asTyped = (text: string): string => text.replace(/\r\n?/g, '\n');

/** A text as a field of one line holds it. */
const oneLine = (text: string): string => text.replace(/[\r\n]/g, '');

/**
 * The fields of the selected note or frame, or the color of several of them, for every kind of
 * diagram (ADR 0975). Shown only while nothing but notes and frames is selected.
 */
@Component({
  selector: 'cx-annotation-inspector',
  imports: [ColorSwatches, Icon, InspectorFrame, InspectorSection, SeveralColorSection],
  templateUrl: './annotation-inspector.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AnnotationInspector {
  /** The texts of the elements, of which the first is the name. */
  readonly searchable = input<Signal<readonly SearchableElement[]>>();

  private readonly store = inject(DocumentStore);
  private readonly selection = inject(Selection);
  private readonly viewMode = inject(ViewMode);
  private readonly controls = inject(CanvasControls);
  private readonly support = this.store.kind.annotations!;

  protected readonly icons = { note: NOTE_ICON, frame: FRAME_ICON, several: SEVERAL_ICON };
  protected readonly readOnly = this.viewMode.on;
  protected readonly linkedOnly = !!this.support.linkedNotesOnly;

  private readonly selected = computed<readonly Annotation[]>(() => {
    const ids = new Set(this.selection.ids());
    return this.support.list(this.store.model()).filter(({ id }) => ids.has(id));
  });

  protected readonly shown = computed<Shown | undefined>(() => {
    const [first, ...others] = this.selected();
    if (!first) return undefined;
    if (others.length > 0) return { type: 'several', count: others.length + 1 };
    return first.type === 'note' ? { type: 'note', note: first } : { type: 'frame', frame: first };
  });

  /** What is shown, as a list: another note or frame gets fields of its own. */
  protected readonly key = computed(() => {
    const [first, ...others] = this.selected();
    return first ? [others.length > 0 ? 'several' : first.id] : [];
  });

  protected readonly color = computed(() => commonValue(this.selected(), ({ color }) => color));

  /** By id, how the elements are called; with the id when the name is not enough. */
  private readonly names = computed(() => {
    const texts = new Map(this.searchable()?.().map((e) => [e.id, e.texts[0]]));
    const all = this.support
      .targets(this.store.model())
      .map((id) => ({ id, name: texts.get(id) || id }));
    const count = new Map<string, number>();
    for (const { name } of all) count.set(name, (count.get(name) ?? 0) + 1);
    return new Map(
      all.map(({ id, name }) => [id, count.get(name)! > 1 ? `${name} (${id})` : name]),
    );
  });

  /** The elements a note can lead to. */
  protected readonly targets = computed<readonly Named[]>(() =>
    [...this.names()].map(([id, name]) => ({ id, name })),
  );

  /** The `to` of the selected note that names no element. */
  protected readonly unknownTarget = computed(() => {
    const shown = this.shown();
    const to = shown?.type === 'note' ? shown.note.to : undefined;
    return to === undefined || this.names().has(to) ? undefined : to;
  });

  /** The elements of the selected frame, also those the diagram does not have. */
  protected readonly elements = computed<readonly Named[]>(() => {
    const shown = this.shown();
    if (shown?.type !== 'frame') return [];
    return [...new Set(shown.frame.around)].map((id) => ({ id, name: this.nameOf(id) }));
  });

  /** Those that can be added to it. */
  protected readonly others = computed(() => {
    const held = new Set(this.elements().map(({ id }) => id));
    return this.targets().filter(({ id }) => !held.has(id));
  });

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    const injector = inject(Injector);
    effect(() => {
      const id = this.controls.fieldWanted();
      const shown = this.shown();
      if (id === null || !shown || shown.type === 'several') return;
      if (id !== (shown.type === 'note' ? shown.note.id : shown.frame.id)) return;
      untracked(() => this.controls.fieldTaken());
      // Once the field is there, and a panel that was closed is open again.
      afterNextRender(() => this.element.querySelector<HTMLElement>('[data-first]')?.focus(), {
        injector,
      });
    });
  }

  protected nameOf(id: string): string {
    return this.names().get(id) ?? id;
  }

  // Saving with the keyboard commits also a field nobody typed in, which must not change the model.

  /** A note needs a text: a field that was emptied gets it back. */
  protected setText(note: NoteAnnotation, field: HTMLTextAreaElement): void {
    if (field.value === asTyped(note.text)) return;
    const text = field.value.trim();
    if (text) this.change(note.id, { text });
    else field.value = asTyped(note.text);
  }

  /** An empty name removes it. */
  protected setName(frame: FrameAnnotation, value: string): void {
    if (value === oneLine(frame.name ?? '')) return;
    this.change(frame.id, { name: value.trim() || undefined });
  }

  /** `''` for none. */
  protected setTarget(note: NoteAnnotation, to: string): void {
    this.change(note.id, { to: to || undefined });
  }

  protected add(frame: FrameAnnotation, field: HTMLSelectElement): void {
    const id = field.value;
    field.value = '';
    if (id) this.change(frame.id, { around: [...frame.around, id] });
  }

  protected takeOut(frame: FrameAnnotation, id: string): void {
    this.change(frame.id, { around: frame.around.filter((name) => name !== id) });
  }

  /** Colors everything shown, as one undo step. */
  protected setColor(color: NodeColor | undefined): void {
    const ids = this.selected().map(({ id }) => id);
    this.store.apply((model) =>
      ids.reduce((next, id) => changeAnnotation(this.support, next, id, { color }), model),
    );
  }

  private change(id: string, changes: AnnotationChanges): void {
    this.store.apply((model) => changeAnnotation(this.support, model, id, changes));
  }

  protected remove(): void {
    const { store, selection, viewMode } = this;
    deleteWithAnnotations({ store, selection, viewMode }, selection.ids(), () => {});
  }

  protected close(): void {
    this.selection.clear();
  }
}
