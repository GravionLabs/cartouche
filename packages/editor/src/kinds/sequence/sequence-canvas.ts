import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type { Rect } from '@gravionlabs/cartouche-format';
import {
  cutSequenceElements,
  FRAGMENT_KINDS,
  type FragmentKind,
  layoutSequenceDiagram,
  participantsOf,
  type SequenceDiagram,
  type SequenceEntry,
} from '@gravionlabs/cartouche-uml';
import { HxButton } from '@gravionlabs/helix-ui';
import { Canvas } from '../../canvas/canvas';
import type { CanvasDrag, CanvasMove } from '../../canvas/canvas-model';
import { CanvasGroupTemplate, CanvasNodeTemplate } from '../../canvas/canvas-node-template';
import { CoversCanvas } from '../../canvas/covers-canvas';
import { ViewMode } from '../../canvas/view-mode';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { mayRun, shortcutById, shortcutOf } from '../../shortcuts/shortcuts';
import { announcer, onDiagramKeys } from '../diagram-keys';
import { cutFrom, DiagramClipboard } from '../diagram-clipboard';
import {
  addNoteAt,
  createMessage,
  dropNodes,
  type Ends,
  fragmentsOf,
  type Gap,
  gapsOf,
  groupAnnouncement,
  groupsAmong,
  lifelineAt,
  LIFELINE_REACH,
  messagesIn,
  notePlace,
  refsIn,
  notesOf,
  placeAtHeight,
  removeElements,
  renameElement,
  selectedItems,
  selectedParticipants,
  wrapSelection,
} from './edits';
import { buildScene } from './scene';
import { copyText, duplicate, pasteText } from './sequence-clipboard';
import { SequenceGroupActions } from './sequence-group-actions';
import { DUPLICATE, GROUP, UNGROUP } from './sequence-shortcuts';
import { WalkthroughStore } from './walkthrough-store';

/** A message that is being made: where it goes and the line that shows it. */
interface Draft extends Ends {
  readonly place: ReturnType<typeof placeAtHeight>;
  readonly y: number;
}

/** A drag from a lifeline, at the point the pointer is now. */
interface Drag {
  readonly from: string;
  readonly start: { readonly x: number; readonly y: number };
  readonly at: { readonly x: number; readonly y: number };
}

/** Less than this is a press, not a drag. */
const DRAG_THRESHOLD = 8;
/** How far the line of a message to oneself reaches out while it is made. */
const SELF_STUB = 32;
const RENAME = shortcutById('rename')!;
/** Room above the current message for the names that stay at the top. */
const NAME_ROOM = 48;
/** Around the names that stay at the top, in px. */
const NAME_GAP = 8;

/** The name of a participant, by its center and top from the corner of the canvas. */
interface PinnedName {
  readonly id: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
}

/** The canvas of a sequence diagram: frames, heads with their lifelines, messages and notes. */
@Component({
  selector: 'cx-sequence-canvas',
  imports: [Canvas, CanvasGroupTemplate, CanvasNodeTemplate, CoversCanvas, HxButton],
  templateUrl: './sequence-canvas.html',
  styleUrl: './sequence-canvas.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown)': 'onKey($event)',
    '(document:copy)': 'clipboard.onCopy($event)',
    '(document:cut)': 'clipboard.onCut($event)',
    '(document:paste)': 'clipboard.onPaste($event)',
  },
})
export class SequenceCanvas {
  private readonly store = inject<DocumentStore<SequenceDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);
  private readonly document = inject(DOCUMENT);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly walkthrough = inject(WalkthroughStore);
  protected readonly groups = inject(SequenceGroupActions);
  private readonly spoken = announcer();
  /** What was last done to the groups, for screen readers. */
  protected readonly groupNews = this.spoken.announcement;
  /** The group a dragged participant would be in if it were dropped now. */
  protected readonly dropTarget = signal<string | undefined>(undefined);
  /** Where the pointer was when a drag began, across. */
  private dragFrom: number | undefined;
  protected readonly viewMode = inject(ViewMode);
  private readonly canvas = viewChild.required(Canvas);
  private readonly renameField = viewChild<ElementRef<HTMLTextAreaElement>>('renameField');
  private readonly textField = viewChild<ElementRef<HTMLInputElement>>('textField');
  /** Ends the listeners of a drag; absent without one. */
  private stopDrag?: () => void;
  /** Counts the drops, so that a node that changed nothing goes back to its place. */
  private readonly drops = signal(0);

  protected readonly scene = computed(() => {
    this.drops();
    return buildScene(this.store.model(), this.walkthrough.reached());
  });

  /**
   * The names of the participants of the current message whose heads are not wholly in view, near
   * the top above their lifelines, where no panel covers them.
   */
  protected readonly pinned = signal<readonly PinnedName[]>([]);

  protected readonly fragmentKinds = FRAGMENT_KINDS;
  protected readonly reach = LIFELINE_REACH;

  protected readonly layout = computed(() => layoutSequenceDiagram(this.store.model()));

  /** The element whose text is being typed on the canvas; gone when the diagram changes. */
  protected readonly renaming = linkedSignal<unknown, string | undefined>({
    source: () => this.store.model(),
    computation: () => undefined,
  });

  /** The message that waits for its text; gone when the diagram changes. */
  protected readonly draft = linkedSignal<unknown, Draft | undefined>({
    source: () => this.store.model(),
    computation: () => undefined,
  });

  private readonly drag = signal<Drag | undefined>(undefined);

  protected readonly participants = computed(() => this.store.model().participants);

  /**
   * The pluses between the rows, none of them in view mode, and the line of a new message. They are drawn in the first head, so
   * that they pan and zoom with the diagram: every place is relative to its top left corner.
   */
  protected readonly tools = computed(() => {
    const diagram = this.store.model();
    const layout = this.layout();
    const first = diagram.participants[0];
    if (!first) return undefined;
    const origin = layout.elements.get(first.id)!;
    const left = layout.lifelines.get(first.id)!.x - origin.x;
    const shown = this.viewMode.on() ? [] : gapsOf(diagram, layout);
    const gaps = shown.map((gap, index) => ({
      gap,
      index,
      x: left - 28,
      top: gap.y - origin.y,
    }));
    return { owner: first.id, gaps, line: this.lineOf(origin) };
  });

  /** What can be done with the selection; absent when that is nothing, and in view mode. */
  protected readonly actions = computed(() => {
    if (this.viewMode.on()) return undefined;
    const diagram = this.store.model();
    const ids = this.selection.ids();
    const offered = {
      group: selectedParticipants(diagram, ids).length > 0,
      ungroup: groupsAmong(diagram, ids).length > 0,
      wrap: selectedItems(diagram, ids).length > 0,
      dissolve: this.selectedFrames().length > 0,
      note: notePlace(diagram, ids) !== undefined,
    };
    return Object.values(offered).some(Boolean) ? offered : undefined;
  });

  private readonly selectedFrames = computed(() => {
    const ids = this.selection.ids();
    return fragmentsOf(this.store.model())
      .map(({ elementId }) => elementId)
      .filter((id) => ids.includes(id));
  });

  constructor() {
    onDiagramKeys(
      [GROUP, UNGROUP],
      () => false,
      (shortcut) => {
        if (this.walkthrough.active() || this.viewMode.on()) return;
        if (shortcut === GROUP) this.groups.group();
        else this.groups.ungroup();
      },
    );
    // A new group is named at once.
    effect(() => {
      const id = this.groups.naming();
      if (id === undefined) return;
      untracked(() => {
        this.groups.naming.set(undefined);
        this.editText(id);
      });
    });
    // Whatever changes the groups is announced, also an undo.
    let shown = this.store.model();
    effect(() => {
      const model = this.store.model();
      const news = groupAnnouncement(shown, model);
      shown = model;
      if (news) untracked(() => this.spoken.announce(news));
    });
    effect(() => {
      const field = this.renameField()?.nativeElement;
      field?.focus({ preventScroll: true });
      field?.select();
    });
    // A new place takes the focus back to the text; another end does not.
    const place = computed(() => this.draft()?.place);
    effect(() => {
      if (place()) this.textField()?.nativeElement.focus({ preventScroll: true });
    });
    // A walkthrough ends what was begun, and brings the current message into view.
    effect(() => {
      if (!this.walkthrough.active()) return;
      this.stopDrag?.();
      this.draft.set(undefined);
      this.renaming.set(undefined);
    });
    effect(() => {
      const entry = this.walkthrough.current()?.entry;
      if (entry) untracked(() => this.revealEntry(entry));
    });
    let walked = false;
    effect(() => {
      const active = this.walkthrough.active();
      if (walked && !active) untracked(() => this.focusFlow());
      walked = active;
    });
    // After the render: the names keep clear of the panels as they are now.
    afterRenderEffect(() => {
      const entry = this.walkthrough.current()?.entry;
      this.canvas().viewChanges();
      this.layout();
      untracked(() => this.pinned.set(entry ? this.namesToPin(entry) : []));
    });
    inject(DestroyRef).onDestroy(() => this.stopDrag?.());
  }

  private namesToPin(entry: SequenceEntry): PinnedName[] {
    const ends = participantsOf(entry);
    const layout = this.layout();
    const canvas = this.canvas();
    const taken: Rect[] = [];
    return this.store.model().participants.flatMap(({ id, name }) => {
      const head = layout.elements.get(id)!;
      if (!ends.includes(id) || !canvas.isHidden(head)) return [];
      // The label is no larger than the head at 100 %, but for its border.
      const size = { width: head.width + 8, height: name.split('\n').length * 20 + 12 };
      const line = canvas.toView({ x: layout.lifelines.get(id)!.x, y: 0 });
      const place = canvas.placeClear(size, { x: line.x, y: NAME_GAP }, taken);
      taken.push({ ...size, x: place.x - size.width / 2, y: place.y });
      return [{ id, name, ...place }];
    });
  }

  /** The message or reference with the heads and lifelines of its participants, across. */
  private revealEntry(entry: SequenceEntry): void {
    const layout = this.layout();
    const box = layout.elements.get(entry.id)!;
    const heads = participantsOf(entry).flatMap(
      (participant) => layout.elements.get(participant) ?? [],
    );
    const left = Math.min(box.x, ...heads.map(({ x }) => x)) - NAME_GAP;
    const right = Math.max(box.x + box.width, ...heads.map(({ x, width }) => x + width)) + NAME_GAP;
    this.canvas().revealWhenDrawn(
      {
        x: left,
        y: box.y - NAME_ROOM,
        width: right - left,
        height: box.height + NAME_ROOM,
      },
      true,
    );
  }

  /** A press on a lifeline: dragged to a lifeline it makes a message at the height it ends at. */
  protected startDrag(event: PointerEvent, from: string): void {
    if (event.button !== 0 || this.walkthrough.active()) return;
    // Neither the head is dragged nor the canvas.
    event.preventDefault();
    event.stopPropagation();
    this.stopDrag?.();
    this.draft.set(undefined);
    // The press does not move the focus: a text that is being typed is kept now.
    this.renameField()?.nativeElement.blur();
    const start = this.canvas().toCanvas(event.clientX, event.clientY);

    const move = (e: PointerEvent) =>
      this.drag.set({ from, start, at: this.canvas().toCanvas(e.clientX, e.clientY) });
    const up = (e: PointerEvent) => {
      const at = this.canvas().toCanvas(e.clientX, e.clientY);
      this.stopDrag?.();
      if (Math.hypot(at.x - start.x, at.y - start.y) < DRAG_THRESHOLD) {
        this.selection.clear();
        return;
      }
      const to = lifelineAt(this.layout(), at);
      if (to === undefined) return;
      this.draft.set({ from, to, y: at.y, place: placeAtHeight(this.store.model(), at.y) });
    };
    const cancel = () => this.stopDrag?.();
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') this.stopDrag?.();
    };
    this.document.addEventListener('pointermove', move);
    this.document.addEventListener('pointerup', up);
    this.document.addEventListener('pointercancel', cancel);
    this.document.addEventListener('keydown', escape);
    this.stopDrag = () => {
      this.document.removeEventListener('pointermove', move);
      this.document.removeEventListener('pointerup', up);
      this.document.removeEventListener('pointercancel', cancel);
      this.document.removeEventListener('keydown', escape);
      this.drag.set(undefined);
      this.stopDrag = undefined;
    };
  }

  protected addAt({ place, y, ends }: Gap): void {
    this.draft.set({ ...ends, place, y });
  }

  protected setEnd(end: 'from' | 'to', id: string): void {
    this.draft.update((draft) => draft && { ...draft, [end]: id });
  }

  /** Enter keeps the message, Escape does not. */
  protected onDraftKey(event: KeyboardEvent, text: string): void {
    if (event.key !== 'Enter' && event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Enter') this.confirm(text);
    else this.cancel();
  }

  protected confirm(text: string): void {
    const draft = this.draft();
    if (!draft) return;
    this.draft.set(undefined);
    let added: string | undefined;
    this.store.apply((model) => {
      const result = createMessage(model, draft, text, draft.place);
      added = result.id;
      return result.diagram;
    });
    if (added !== undefined) this.selection.set([added]);
    this.focusFlow();
  }

  protected cancel(): void {
    this.draft.set(undefined);
    this.focusFlow();
  }

  /** What was last done with the clipboard, for screen readers. */
  protected readonly announcement = signal('');

  protected readonly clipboard = new DiagramClipboard({
    document: inject(DOCUMENT),
    element: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    // A walkthrough locks the document.
    locked: () => this.store.locked(),
    busy: () => this.drag() !== undefined,
    copy: () => copyText(this.store.model(), this.selection.ids()),
    cut: (copied) => {
      cutFrom(this.store, copied, (model) => cutSequenceElements(model, copied.ids));
      this.selection.clear();
    },
    paste: (text) => pasteText(this.store, text, this.selection.ids()),
    duplicate: () => duplicate(this.store, this.selection.ids()),
    show: ({ ids, area }) => {
      this.selection.set(ids);
      this.canvas().revealWhenDrawn(area, true);
    },
    // The same words again are only read after a change of the text.
    announce: (message) =>
      this.announcement.update((last) => (last === message ? `${message}\u00a0` : message)),
  });

  protected readonly menu = {
    clipboard: this.clipboard,
    canRename: (id: string) => {
      return !this.walkthrough.active() && this.textOf(id) !== undefined;
    },
    rename: (id: string) => {
      if (!this.store.locked()) this.editText(id);
    },
  };

  protected onKey(event: KeyboardEvent): void {
    this.startRename(event);
    this.clipboard.onDuplicate(event, DUPLICATE);
  }

  private startRename(event: KeyboardEvent): void {
    const shortcut = shortcutOf(event, [RENAME]);
    if (!shortcut || !mayRun(event, shortcut, this.document) || this.walkthrough.active()) return;
    const [id, ...more] = this.selection.ids();
    if (id === undefined || more.length > 0 || this.textOf(id) === undefined) return;
    event.preventDefault();
    this.editText(id);
  }

  /** A double click on a name or a text does what F2 does to the selection. */
  protected renameAt(event: MouseEvent, id: string): void {
    // f-flow zooms in on a double click outside a node, as on the condition of a frame.
    event.stopPropagation();
    // With a modifier the clicks change the selection.
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    // A walkthrough locks the document.
    if (this.store.locked() || !this.canvas().doubleClicked()) return;
    this.selection.set([id]);
    this.editText(id);
  }

  private editText(id: string): void {
    this.canvas().reveal(this.layout().elements.get(id)!, false);
    this.renaming.set(id);
  }

  /** Enter and leaving the field keep the text, Escape does not; Shift+Enter is a line break. */
  protected onRenameKey(event: KeyboardEvent, id: string): void {
    const field = event.target as HTMLTextAreaElement;
    // Save and Open go on to the editor, with the text as typed.
    if ((event.ctrlKey || event.metaKey) && ['s', 'o'].includes(event.key.toLowerCase())) {
      this.rename(id, field.value);
      return;
    }
    // Arrows, space and delete are for the text, not for the canvas.
    event.stopPropagation();
    if (event.key !== 'Escape' && (event.key !== 'Enter' || event.shiftKey)) return;
    event.preventDefault();
    if (event.key === 'Enter') this.rename(id, field.value);
    else this.renaming.set(undefined);
    this.focusFlow();
  }

  /** As {@link rename}, but the field stays. */
  protected previewRename(id: string, text: string): void {
    this.store.apply((model) => renameElement(model, id, text));
  }

  protected rename(id: string, text: string): void {
    if (this.renaming() !== id) return;
    this.renaming.set(undefined);
    this.store.apply((model) => renameElement(model, id, text));
  }

  /** The text F2 edits; undefined for what is not in the diagram. */
  private textOf(id: string): string | undefined {
    const diagram = this.store.model();
    if (!this.layout().elements.has(id)) return undefined;
    return (
      diagram.participants.find((p) => p.id === id)?.name ??
      diagram.groups?.find((g) => g.id === id)?.name ??
      notesOf(diagram).find(({ elementId }) => elementId === id)?.note.text ??
      fragmentsOf(diagram)
        .filter(({ elementId }) => elementId === id)
        .map(({ fragment }) => fragment.label ?? '')[0] ??
      refsIn(diagram.messages)
        .filter((ref) => ref.id === id)
        .map(({ ref }) => ref)[0] ??
      messagesIn(diagram.messages)
        .filter((message) => message.id === id)
        .map(({ text }) => text ?? '')[0]
    );
  }

  /** The line of the message that is dragged or waits for its text. */
  private lineOf(origin: { readonly x: number; readonly y: number }) {
    const drag = this.drag();
    const draft = this.draft();
    const lifelines = this.layout().lifelines;
    const xOf = (id: string) => lifelines.get(id)?.x;
    let from: number | undefined;
    let to: number | undefined;
    let y: number;
    if (drag) {
      from = xOf(drag.from);
      to = drag.at.x;
      y = drag.at.y;
    } else if (draft) {
      from = xOf(draft.from);
      to = xOf(draft.to);
      y = draft.y;
    } else {
      return undefined;
    }
    if (from === undefined || to === undefined) return undefined;
    if (draft && draft.from === draft.to) to = from + SELF_STUB;
    return {
      left: Math.min(from, to) - origin.x,
      top: y - origin.y,
      width: Math.abs(to - from),
      back: to < from,
    };
  }

  private focusFlow(): void {
    this.element.nativeElement.querySelector<HTMLElement>('f-flow')?.focus({ preventScroll: true });
  }

  protected wrap(kind: FragmentKind): void {
    const result = wrapSelection(this.store.model(), this.selection.ids(), kind);
    if ('refusal' in result) {
      this.groups.refusal.set(result.refusal);
      return;
    }
    this.store.apply(() => result.diagram);
    this.selection.set([result.id]);
  }

  protected dissolve(): void {
    const frames = this.selectedFrames();
    this.store.apply((model) => removeElements(model, frames));
    this.selection.clear();
  }

  protected addNote(event: Event, input: HTMLInputElement): void {
    event.preventDefault();
    this.store.apply((model) => addNoteAt(model, this.selection.ids(), input.value));
    input.value = '';
  }

  /**
   * Marks the group that dragged participants would be in. Only the mark changes: new nodes would
   * end the drag.
   */
  protected onDraggedOver(drag: CanvasDrag | undefined): void {
    const diagram = this.store.model();
    const ids = drag ? selectedParticipants(diagram, drag.ids) : [];
    const [first] = ids;
    if (!drag || first === undefined) {
      this.dragFrom = undefined;
      this.dropTarget.set(undefined);
      return;
    }
    this.dragFrom ??= drag.at.x;
    const by = drag.at.x - this.dragFrom;
    const layout = this.layout();
    const moves = ids.map((id) => {
      const { x, y } = layout.elements.get(id)!;
      return { id, position: { x: x + by, y } };
    });
    const after = dropNodes(diagram, moves);
    this.dropTarget.set(after.groups?.find((g) => g.participants.includes(first))?.id);
  }

  protected onMoved(moves: readonly CanvasMove[]): void {
    this.store.apply((model) => dropNodes(model, moves));
    this.drops.update((n) => n + 1);
  }

  protected onDelete(ids: readonly string[]): void {
    this.store.apply((model) => removeElements(model, ids));
    this.selection.clear();
  }
}
