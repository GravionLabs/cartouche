import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import {
  addBranch,
  changeBranch,
  changeFragment,
  changeMessage,
  changeNote,
  changeParticipant,
  type Fragment,
  FRAGMENT_KINDS,
  type Message,
  MESSAGE_KINDS,
  type Note,
  type Participant,
  PARTICIPANT_KINDS,
  removeBranch,
  type SequenceChanges,
  type SequenceDiagram,
} from '@gravionlabs/cartouche-uml';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { InspectorFrame } from '../../inspector/inspector-frame';
import { InspectorSection } from '../../inspector/inspector-section';
import { Icon } from '../../shell/icon';
import { fragmentsOf, messagesIn, notesOf, removeElements } from './edits';
import { WalkthroughPanel } from './walkthrough-panel';
import { WalkthroughStore } from './walkthrough-store';

// Material Icons (Apache 2.0): "swap_horiz", "person", "trending_flat", "crop_square",
// "sticky_note_2" and "select_all".
const ICONS = {
  diagram: 'M6.99 11 3 15l3.99 4v-3H14v-2H6.99v-3zM21 9l-3.99-4v3H10v2h7.01v3L21 9z',
  participant:
    'M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z',
  message: 'M22 12l-4-4v3H3v2h15v3z',
  fragment:
    'M18 4H6c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H6V6h12v12z',
  note: 'M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h10l6-6V5c0-1.1-.9-2-2-2zM7 8h10v2H7V8zm5 6H7v-2h5v2zm2 5.5V14h5.5L14 19.5z',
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
  | { readonly type: 'diagram' }
  | { readonly type: 'participant'; readonly id: string; readonly element: Participant }
  | { readonly type: 'message'; readonly id: string; readonly element: Message }
  | { readonly type: 'fragment'; readonly id: string; readonly element: Fragment }
  | { readonly type: 'note'; readonly id: string; readonly element: Note }
  | { readonly type: 'several'; readonly count: number };

/**
 * The fields of the selected participant, message, fragment or note, or of the diagram when nothing
 * is. During a walkthrough its panel takes their place.
 */
@Component({
  selector: 'cx-sequence-inspector',
  imports: [Icon, InspectorFrame, InspectorSection, WalkthroughPanel],
  templateUrl: './sequence-inspector.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SequenceInspector {
  private readonly store = inject<DocumentStore<SequenceDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);
  protected readonly walkthrough = inject(WalkthroughStore);

  protected readonly icons = ICONS;
  protected readonly participantKinds = PARTICIPANT_KINDS;
  protected readonly messageKinds = MESSAGE_KINDS;
  protected readonly messageKindNames = MESSAGE_KIND_NAMES;
  protected readonly fragmentKinds = FRAGMENT_KINDS;

  protected readonly diagram = this.store.model;

  protected readonly messages = computed(() => messagesIn(this.diagram().messages));

  protected readonly shown = computed<Shown>(() => {
    const diagram = this.diagram();
    const fragments = fragmentsOf(diagram);
    const notes = notesOf(diagram);
    const found = this.selection.ids().flatMap((id): Shown[] => {
      const participant = diagram.participants.find((p) => p.id === id);
      if (participant) return [{ type: 'participant', id, element: participant }];
      const message = this.messages().find((m) => m.id === id);
      if (message) return [{ type: 'message', id, element: message }];
      const fragment = fragments.find((f) => f.elementId === id);
      if (fragment) return [{ type: 'fragment', id, element: fragment.fragment }];
      const note = notes.find((n) => n.elementId === id);
      return note ? [{ type: 'note', id, element: note.note }] : [];
    });
    if (found.length > 1) return { type: 'several', count: found.length };
    return found[0] ?? { type: 'diagram' };
  });

  /** What is shown, as a list: another element gets fields of its own. */
  protected readonly key = computed(() => {
    const shown = this.shown();
    return ['id' in shown ? shown.id : shown.type];
  });

  protected nameOf(participantId: string): string {
    return this.diagram().participants.find((p) => p.id === participantId)?.name ?? participantId;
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

  protected setDiagramName(field: HTMLInputElement): void {
    const name = field.value.trim();
    if (name) this.store.apply((model) => (model.name === name ? model : { ...model, name }));
    field.value = this.diagram().name;
  }

  protected setDescription(value: string): void {
    const description = value.trim();
    this.store.apply((model) => {
      if ((model.description ?? '') === description) return model;
      const { description: _, ...rest } = model;
      return description ? { ...rest, description } : rest;
    });
  }

  protected setParticipantName(id: string, field: HTMLInputElement): void {
    this.store.apply((model) => changeParticipant(model, id, { name: field.value.trim() }));
    field.value = this.nameOf(id);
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
