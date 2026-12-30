import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  layoutSequenceDiagram,
  parseSequenceDiagram,
  sequenceDiagramKind,
  type SequenceDiagram,
} from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import { DocumentRegistry } from '../../documents/document-registry';
import type { DocumentStore } from '../../documents/document-store';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { Selection } from '../../documents/view-state';
import {
  dropNodes,
  groupAnnouncement,
  groupSelection,
  removeElements,
  renameElement,
} from './edits';
import { sequenceEditor } from './index';
import { SAMPLE } from './testing';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const groupOf = (...ids: string[]) =>
  `groups:\n  - id: shop\n    name: Shop\n    color: teal\n    participants:\n${ids.map((id) => `      - ${id}\n`).join('')}messages:\n`;

describe('groups of participants in the editor', () => {
  it('are drawn behind the fragments and kept on saving', async () => {
    TestBed.configureTestingModule({ providers: [{ provide: HOST, useValue: new MemoryHost() }] });
    const model = parseSequenceDiagram(SAMPLE.replace('messages:\n', groupOf('b', 'c')));
    const open = await TestBed.inject(DocumentRegistry).open(sequenceEditor, {
      model,
      name: 'Sample',
    });
    const store = open.store as DocumentStore<SequenceDiagram>;
    const fixture = TestBed.createComponent(Shell);
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    const boxes = [...element.querySelectorAll<HTMLElement>('.f-group')];
    expect(boxes.map((box) => box.getAttribute('aria-label'))).toEqual([
      'Group Shop: Bob, Carl',
      'Fragment alt [yes] [no]',
    ]);
    expect(boxes[0]!.textContent.trim()).toBe('Shop');
    expect(boxes[0]!.getAttribute('tabindex')).toBe('0');

    store.apply((before) => removeElements(before, ['c']));
    expect(sequenceDiagramKind.serialize(store.model())).toContain(groupOf('b'));
  });
});

describe('the edits of groups on the canvas', () => {
  const plain = parseSequenceDiagram(SAMPLE);
  const shop = parseSequenceDiagram(SAMPLE.replace('messages:\n', groupOf('b', 'c')));
  const members = (diagram: SequenceDiagram) => diagram.groups?.map((g) => g.participants);
  const across = (diagram: SequenceDiagram, id: string, by: number) => {
    const { x, y } = layoutSequenceDiagram(diagram).elements.get(id)!;
    return { id, position: { x: x + by, y } };
  };

  it('group the selected participants under a name no group has', () => {
    const first = groupSelection(plain, ['c', 'b', 'first']);
    expect(first).toMatchObject({ id: 'group-1' });
    const one = (first as { diagram: SequenceDiagram }).diagram;
    expect(one.groups).toEqual([{ id: 'group-1', name: 'Group', participants: ['b', 'c'] }]);
    const second = groupSelection(one, ['a']) as { diagram: SequenceDiagram };
    expect(second.diagram.groups?.map((g) => g.name)).toEqual(['Group', 'Group 2']);
  });

  it.each([
    [['first'], 'Select the participants of the group first.'],
    [['a', 'c'], 'These participants do not stand beside each other.'],
    [['a', 'b'], 'Bob is in the group “Shop” already. Take that apart first.'],
  ])('say why %j cannot be grouped', (ids, refusal) => {
    const diagram = ids.includes('c') ? plain : shop;
    expect(groupSelection(diagram, ids)).toEqual({ refusal });
  });

  it('rename a group and take it apart without its participants', () => {
    expect(renameElement(shop, 'shop', ' Store ').groups?.[0]?.name).toBe('Store');
    expect(renameElement(shop, 'shop', ' ')).toBe(shop);
    const apart = removeElements(shop, ['shop']);
    expect(apart.groups).toBeUndefined();
    expect(apart.participants).toBe(shop.participants);
  });

  it('let a participant leave that is dropped beyond the box, also past nobody', () => {
    expect(members(dropNodes(shop, [across(shop, 'c', 200)]))).toEqual([['b']]);
    // A nudge within the box changes nothing.
    expect(dropNodes(shop, [across(shop, 'c', 8)])).toBe(shop);
    // The whole group moves as one.
    expect(dropNodes(shop, [across(shop, 'b', 40), across(shop, 'c', 40)])).toBe(shop);
  });

  it('let a participant join that is dropped between those of a group', () => {
    const { lifelines } = layoutSequenceDiagram(shop);
    const by = (lifelines.get('b')!.x + lifelines.get('c')!.x) / 2 - lifelines.get('a')!.x;
    const joined = dropNodes(shop, [across(shop, 'a', by)]);
    expect(joined.participants.map((p) => p.id)).toEqual(['b', 'a', 'c']);
    expect(members(joined)).toEqual([['b', 'c', 'a']]);
  });

  it('put into words what happened to the groups', () => {
    const made = (groupSelection(plain, ['b', 'c']) as { diagram: SequenceDiagram }).diagram;
    expect(groupAnnouncement(plain, made)).toBe('Group Group made of Bob, Carl');
    expect(groupAnnouncement(shop, renameElement(shop, 'shop', 'Store'))).toBe(
      'Group Shop renamed to Store',
    );
    expect(groupAnnouncement(shop, removeElements(shop, ['shop']))).toBe('Group Shop taken apart');
    expect(groupAnnouncement(shop, removeElements(shop, ['b', 'c']))).toBe('Group Shop removed');
    expect(groupAnnouncement(shop, dropNodes(shop, [across(shop, 'c', 200)]))).toBe(
      'Carl left group Shop',
    );
    expect(groupAnnouncement(shop, shop)).toBeUndefined();
  });
});

describe('making groups in the editor', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let store: DocumentStore<SequenceDiagram>;
  let selection: Selection;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [{ provide: HOST, useValue: new MemoryHost() }] });
    const open = await TestBed.inject(DocumentRegistry).open(sequenceEditor, {
      model: parseSequenceDiagram(SAMPLE),
      name: 'Sample',
    });
    store = open.store as DocumentStore<SequenceDiagram>;
    selection = open.injector.get(Selection);
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    await fixture.whenStable();
  });

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };
  const press = async (init: KeyboardEventInit, on: Element = element.querySelector('f-flow')!) => {
    on.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
    await settle();
  };
  const field = (selector: string) => element.querySelector<HTMLInputElement>(selector)!;
  const said = () =>
    [...element.querySelectorAll('cx-sequence-canvas .announcement')]
      .map((p) => p.textContent.trim())
      .join('');

  it('groups with Mod+G, names the group at once, and takes each back with one undo', async () => {
    selection.set(['b', 'c']);
    await press({ key: 'g', ctrlKey: true });

    const name = field('textarea[aria-label="Group name"]');
    expect(name.value).toBe('Group');
    expect(said()).toBe('Group Group made of Bob, Carl');
    name.value = 'Shop';
    await press({ key: 'Enter' }, name);
    expect(store.model().groups?.[0]?.name).toBe('Shop');
    expect(said()).toBe('Group Group renamed to Shop');

    store.undo();
    expect(store.model().groups?.[0]?.name).toBe('Group');
    await settle();
    store.undo();
    expect(store.model().groups).toBeUndefined();
    await settle();
    expect(said()).toBe('Group Group taken apart');
  });

  it('says in the toolbar why it cannot group', async () => {
    selection.set(['a', 'c']);
    await settle();
    field('[data-group]').click();
    await settle();

    expect(element.querySelector('.refusal')!.textContent).toContain('do not stand beside');
    expect(store.model().groups).toBeUndefined();
  });

  it('says why Mod+G does nothing without a selection', async () => {
    await press({ key: 'g', ctrlKey: true });

    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'Select the participants of the group first.',
    );
    expect(store.model().groups).toBeUndefined();

    selection.set(['a']);
    await settle();
    expect(element.querySelector('.refusal')).toBeNull();
  });

  it('marks the group a dragged participant would be in', async () => {
    selection.set(['b', 'c']);
    await press({ key: 'g', ctrlKey: true });
    await press({ key: 'Escape' }, field('textarea[aria-label="Group name"]'));
    const canvas = fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
    const { lifelines } = layoutSequenceDiagram(store.model());
    const between = (lifelines.get('b')!.x + lifelines.get('c')!.x) / 2;
    const dragged = async (x: number) => {
      canvas.draggedOver.emit({ ids: ['a'], at: { x, y: 0 } });
      await settle();
      return element.querySelectorAll('.participants.drop').length;
    };

    expect(await dragged(lifelines.get('a')!.x)).toBe(0);
    expect(await dragged(between)).toBe(1);
    canvas.draggedOver.emit(undefined);
    await settle();
    expect(element.querySelectorAll('.participants.drop')).toHaveLength(0);
  });

  it('renames with F2, colors in the inspector and takes apart with Mod+Shift+G', async () => {
    selection.set(['b', 'c']);
    await press({ key: 'g', ctrlKey: true });
    await press({ key: 'Escape' }, field('textarea[aria-label="Group name"]'));
    await press({ key: 'F2' });
    expect(field('textarea[aria-label="Group name"]')).not.toBeNull();
    await press({ key: 'Escape' }, field('textarea[aria-label="Group name"]'));

    const named = field('cx-sequence-inspector input[name="name"]');
    named.value = ' Shop ';
    named.dispatchEvent(new Event('change'));
    await settle();
    expect(store.model().groups?.[0]?.name).toBe('Shop');
    expect(said()).toBe('Group Group renamed to Shop');

    field('cx-sequence-inspector [aria-label="teal"]').click();
    await settle();
    expect(store.model().groups?.[0]?.color).toBe('teal');
    expect(said()).toBe('Color of group Shop: teal');

    await press({ key: 'G', ctrlKey: true, shiftKey: true });
    expect(store.model().groups).toBeUndefined();
    expect(store.model().participants).toHaveLength(3);
  });
});
