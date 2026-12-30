import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  addBranch,
  changeBranch,
  changeFragment,
  changeGroup,
  changeInteractionRef,
  changeMessage,
  changeNote,
  changeParticipant,
  type Fragment,
  FRAGMENT_KINDS,
  type InteractionRef,
  isRef,
  type Message,
  MESSAGE_KINDS,
  type Note,
  type Participant,
  PARTICIPANT_KINDS,
  type ParticipantGroup,
  removeBranch,
  setSequenceNumbered,
  type SequenceChanges,
  type SequenceDiagram,
  type SequenceEntry,
} from '@gravionlabs/cartouche-uml';
import type { NodeColor } from '@gravionlabs/cartouche-format';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { ColorSwatches } from '../../inspector/color-swatches';
import { InspectorFrame } from '../../inspector/inspector-frame';
import { InspectorSection } from '../../inspector/inspector-section';
import { Icon } from '../../shell/icon';
import { LinkedFiles } from '../../shell/linked-files';
import { entriesIn, fragmentsOf, notesOf, removeElements } from './edits';
import { WalkthroughPanel } from './walkthrough-panel';
import { WalkthroughStore } from './walkthrough-store';

// Material Icons (Apache 2.0): "workspaces", "account_tree", "person", "trending_flat", "crop_square",
// "sticky_note_2", "select_all" and "open_in_new".
const ICONS = {
  group:
    'M6 13c-2.2 0-4 1.8-4 4s1.8 4 4 4 4-1.8 4-4-1.8-4-4-4zm6-10C9.8 3 8 4.8 8 7s1.8 4 4 4 4-1.8 4-4-1.8-4-4-4zm6 10c-2.2 0-4 1.8-4 4s1.8 4 4 4 4-1.8 4-4-1.8-4-4-4z',
  diagram: 'M14 9v2h-3V9H8.5V7H11V1H4v6h2.5v2H4v6h2.5v2H4v6h7v-6H8.5v-2H11v-2h3v2h7V9z',
  participant:
    'M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z',
  message: 'M22 12l-4-4v3H3v2h15v3z',
  fragment:
    'M18 4H6c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H6V6h12v12z',
  note: 'M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h10l6-6V5c0-1.1-.9-2-2-2zM7 8h10v2H7V8zm5 6H7v-2h5v2zm2 5.5V14h5.5L14 19.5z',
  reference:
    'M19 19H5V5h7V3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z',
  several:
    'M3 5h2V3c-1.1 0-2 .9-2 2zm0 8h2v-2H3v2zm4 8h2v-2H7v2zM3 9h2V7H3v2zm10-6h-2v2h2V3zm6 0v2h2c0-1.1-.9-2-2-2zM5 21v-2H3c0 1.1.9 2 2 2zm-2-4h2v-2H3v2zM9 3H7v2h2V3zm2 18h2v-2h-2v2zm8-8h2v-2h-2v2zm0 8c1.1 0 2-.9 2-2h-2v2zm0-12h2V7h-2v2zm0 8h2v-2h-2v2zm-4 4h2v-2h-2v2zm0-16h2V3h-2v2zM7 17h10V7H7v10zm2-8h6v6H9V9z',
} as const;

const MESSAGE_KIND_NAMES: Readonly<Record<(typeof MESSAGE_KINDS)[number], string>> = {
  sync: 'Synchronous',
  async: 'Asynchronous',
  reply: 'Reply',
  create: 'Create',
  destroy: 'Destroy',
};

type Shown =
  | { readonly type: 'diagram'; readonly name: string; readonly numbered: boolean }
  | { readonly type: 'participant'; readonly id: string; readonly element: Participant }
  | { readonly type: 'group'; readonly id: string; readonly element: ParticipantGroup }
  | { readonly type: 'message'; readonly id: string; readonly element: Message }
  | { readonly type: 'fragment'; readonly id: string; readonly element: Fragment }
  | { readonly type: 'reference'; readonly id: string; readonly element: InteractionRef }
  | { readonly type: 'note'; readonly id: string; readonly element: Note }
  | { readonly type: 'several'; readonly count: number };

/**
 * The fields of the selected participant, message, reference, fragment or note, else those of the diagram. During a walkthrough its panel takes their place.
 */
@Component({
  selector: 'cx-sequence-inspector',
  imports: [ColorSwatches, Icon, InspectorFrame, InspectorSection, WalkthroughPanel],
  templateUrl: './sequence-inspector.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SequenceInspector {
  private readonly store = inject<DocumentStore<SequenceDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);
  private readonly linked = inject(LinkedFiles);
  /** Why the file of a reference was not opened. */
  private readonly unopened = signal<{
    readonly ref: string;
    readonly file: string;
    readonly text: string;
  } | null>(null);
  protected readonly walkthrough = inject(WalkthroughStore);

  protected readonly icons = ICONS;
  protected readonly participantKinds = PARTICIPANT_KINDS;
  protected readonly messageKinds = MESSAGE_KINDS;
  protected readonly messageKindNames = MESSAGE_KIND_NAMES;
  protected readonly fragmentKinds = FRAGMENT_KINDS;

  protected readonly diagram = this.store.model;

  /** The messages and references, which notes can follow. */
  protected readonly entries = computed(() => entriesIn(this.diagram().messages));

  protected readonly shown = computed<Shown>(() => {
    const diagram = this.diagram();
    const fragments = fragmentsOf(diagram);
    const notes = notesOf(diagram);
    const found = this.selection.ids().flatMap((id): Shown[] => {
      const participant = diagram.participants.find((p) => p.id === id);
      if (participant) return [{ type: 'participant', id, element: participant }];
      const group = diagram.groups?.find((g) => g.id === id);
      if (group) return [{ type: 'group', id, element: group }];
      const entry = this.entries().find((m) => m.id === id);
      if (entry) {
        return isRef(entry)
          ? [{ type: 'reference', id, element: entry }]
          : [{ type: 'message', id, element: entry }];
      }
      const fragment = fragments.find((f) => f.elementId === id);
      if (fragment) return [{ type: 'fragment', id, element: fragment.fragment }];
      const note = notes.find((n) => n.elementId === id);
      return note ? [{ type: 'note', id, element: note.note }] : [];
    });
    if (found.length > 1) return { type: 'several', count: found.length };
    return found[0] ?? { type: 'diagram', name: diagram.name, numbered: diagram.numbered ?? false };
  });

  /** What is shown, as a list: another element gets fields of its own. */
  protected readonly key = computed(() => {
    const shown = this.shown();
    return ['id' in shown ? shown.id : shown.type];
  });

  protected nameOf(participantId: string): string {
    return this.diagram().participants.find((p) => p.id === participantId)?.name ?? participantId;
  }

  protected textOf(entry: SequenceEntry): string {
    return (isRef(entry) ? entry.ref : entry.text) || entry.id;
  }

  /**
   * The participants a reference or note can be over, with those it names (`ids`) that are unknown.
   */
  protected coverable(ids: readonly string[]): readonly { id: string; name: string }[] {
    const { participants } = this.diagram();
    const unknown = [...new Set(ids)].filter((id) => !participants.some((p) => p.id === id));
    return [...participants, ...unknown.map((id) => ({ id, name: `${id} (unknown)` }))];
  }

  /** An empty text keeps the one it has. */
  protected setRefText(id: string, field: HTMLTextAreaElement): void {
    this.store.apply((model) => changeInteractionRef(model, id, { ref: field.value.trim() }));
    field.value =
      this.entries()
        .filter(isRef)
        .find((e) => e.id === id)?.ref ?? '';
  }

  protected setRefFile(id: string, value: string): void {
    this.store.apply((model) => changeInteractionRef(model, id, { file: value.trim() }));
  }

  protected canOpen({ file }: InteractionRef): boolean {
    return this.linked.canOpen(this.store.file(), file);
  }

  protected async openFile({ id, file }: InteractionRef): Promise<void> {
    const from = this.store.file();
    if (!from || !file) return;
    this.unopened.set(null);
    const text = await this.linked.open(from, file);
    if (text !== null) this.unopened.set({ ref: id, file, text });
  }

  /** Only while the reference names the file that was not opened. */
  protected openError({ id, file }: InteractionRef): string | null {
    const unopened = this.unopened();
    return unopened?.ref === id && unopened.file === file ? unopened.text : null;
  }

  /** The last participant stays: a reference is over at least one. */
  protected setCovered(ref: InteractionRef, end: string, field: HTMLInputElement): void {
    const over = this.chosen(ref.over, end, field);
    if (over) this.store.apply((model) => changeInteractionRef(model, ref.id, { over }));
  }

  /** The last participant stays: a note is at one at least. */
  protected setNoteParticipant(id: string, note: Note, end: string, field: HTMLInputElement): void {
    const on = this.chosen(note.on, end, field);
    if (on) this.setNote(id, { on });
  }

  /** The list after `end` was checked or unchecked; nothing, with the box kept, for an empty one. */
  private chosen(
    ids: readonly string[],
    end: string,
    field: HTMLInputElement,
  ): readonly string[] | undefined {
    const next = this.coverable(ids)
      .map(({ id }) => id)
      .filter((id) => (id === end ? field.checked : ids.includes(id)));
    if (next.length > 0) return next;
    field.checked = true;
    return undefined;
  }

  protected setNumbered(numbered: boolean): void {
    this.store.apply((model) => setSequenceNumbered(model, numbered));
  }

  protected remove(): void {
    const ids = this.selection.ids();
    this.store.apply((model) => removeElements(model, ids));
    this.selection.clear();
  }

  protected close(): void {
    this.selection.clear();
  }

  // A field that was emptied although it is needed, gets its value back: the model does not change,
  // so the binding would not.

  protected setParticipantName(id: string, field: HTMLInputElement): void {
    this.store.apply((model) => changeParticipant(model, id, { name: field.value.trim() }));
    field.value = this.nameOf(id);
  }

  protected setGroupName(id: string, field: HTMLInputElement): void {
    this.store.apply((model) => changeGroup(model, id, { name: field.value.trim() }));
    field.value = this.diagram().groups?.find((g) => g.id === id)?.name ?? '';
  }

  protected setGroupColor(id: string, color: NodeColor | undefined): void {
    this.store.apply((model) => changeGroup(model, id, { color }));
  }

  protected setParticipantKind(id: string, value: string): void {
    const kind = PARTICIPANT_KINDS.find((known) => known === value);
    if (kind) this.store.apply((model) => changeParticipant(model, id, { kind }));
  }

  protected setMessage(id: string, changes: SequenceChanges<Omit<Message, 'id'>>): void {
    this.store.apply((model) => changeMessage(model, id, changes));
  }

  protected setMessageKind(id: string, value: string): void {
    const kind = MESSAGE_KINDS.find((known) => known === value);
    if (kind) this.setMessage(id, { kind });
  }

  protected setOperator(id: string, value: string): void {
    const fragment = FRAGMENT_KINDS.find((known) => known === value);
    if (fragment) this.store.apply((model) => changeFragment(model, id, { fragment }));
  }

  protected setCondition(id: string, value: string): void {
    this.store.apply((model) => changeFragment(model, id, { label: value.trim() }));
  }

  protected setBranch(id: string, index: number, value: string): void {
    this.store.apply((model) => changeBranch(model, id, index, { label: value.trim() }));
  }

  protected addBranch(id: string): void {
    this.store.apply((model) => addBranch(model, id));
  }

  protected removeBranch(id: string, index: number): void {
    this.store.apply((model) => removeBranch(model, id, index));
  }

  /** A note with an empty text keeps the one it has. */
  protected setNoteText(id: string, field: HTMLTextAreaElement): void {
    this.setNote(id, { text: field.value.trim() });
    field.value = notesOf(this.diagram()).find((n) => n.elementId === id)?.note.text ?? '';
  }

  protected setNote(id: string, changes: SequenceChanges<Note>): void {
    this.store.apply((model) => changeNote(model, id, changes));
  }

  /** Enter keeps the text; Shift+Enter is a line break. */
  protected onTextKey(event: Event): void {
    if ((event as KeyboardEvent).shiftKey) return;
    event.preventDefault();
    event.target!.dispatchEvent(new Event('change', { bubbles: true }));
  }
}
