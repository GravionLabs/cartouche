import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  changeActivityNode,
  type ActivityDiagram,
  parseActivityDiagram,
} from '@gravionlabs/cartouche-uml';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { activityDiagramEditor } from './activity-diagram-editor';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const SAMPLE = `kind: activity-diagram
version: 1
name: Order
nodes:
  - id: start
    type: initial
  - id: check
    name: Check
  - id: paid
    type: decision
    name: Paid?
  - id: split
    type: fork
  - id: join
    type: fork
  - id: done
    type: final
flows:
  - id: begin
    from: start
    to: check
  - id: then
    from: check
    to: paid
  - id: yes
    from: paid
    to: split
    guard: paid
  - id: no
    from: paid
    to: done
`;

describe('activity diagram inspector', () => {
  let element: HTMLElement;
  let document_: OpenDocument;
  let host: MemoryHost;

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };

  beforeEach(async () => {
    host = new MemoryHost();
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: host }, provideEditorKinds(activityDiagramEditor)],
    });
    element = TestBed.createComponent(Shell).nativeElement;
    // In the page, so that fields can have the focus.
    document.body.append(element);
    document_ = await TestBed.inject(DocumentRegistry).open(activityDiagramEditor, {
      model: parseActivityDiagram(SAMPLE),
      name: 'Order',
    });
    await settle();
  });
  afterEach(() => element.remove());

  const model = () => document_.store.model() as ActivityDiagram;
  const node = (id: string) => model().nodes.find((n) => n.id === id)!;
  const flow = (id: string) => model().flows.find((f) => f.id === id)!;
  const flowIds = () => model().flows.map(({ id }) => id);
  const select = async (...ids: string[]) => {
    document_.injector.get(Selection).set(ids);
    await settle();
  };
  const inspector = () => element.querySelector<HTMLElement>('cx-activity-inspector')!;
  const field = (name: string) => inspector().querySelector<HTMLInputElement>(`[name="${name}"]`)!;
  const change = async (name: string, value: string) => {
    const input = field(name);
    input.value = value;
    input.dispatchEvent(new Event('change'));
    await settle();
  };
  const click = async (selector: string) => {
    inspector().querySelector<HTMLElement>(selector)!.click();
    await settle();
  };
  const options = (name: string) =>
    [...field(name).querySelectorAll('option')].map((o) => o.textContent!.trim());
  /** Each change can be taken back on its own. */
  const oneUndoStep = async (act: () => Promise<unknown>) => {
    const before = model();
    await act();
    const after = model();
    expect(after).not.toBe(before);
    document_.store.undo();
    expect(model()).toBe(before);
    document_.store.redo();
    expect(model()).toBe(after);
    await settle();
  };

  it('edits the name, description and color of a node', async () => {
    await select('check');
    await oneUndoStep(() => change('name', 'Verify'));
    await oneUndoStep(() => change('description', 'Look.'));
    await oneUndoStep(() => click('cx-color-swatches [aria-label="red"]'));
    expect(node('check')).toMatchObject({ name: 'Verify', description: 'Look.', color: 'red' });
  });

  it('gives an action its name back and takes that of a decision', async () => {
    await select('check');
    await change('name', '  ');
    expect(node('check').name).toBe('Check');
    expect(field('name').value).toBe('Check');

    await select('paid');
    await oneUndoStep(() => change('name', ''));
    expect(node('paid').name).toBeUndefined();
  });

  it('shows no name for a node whose type has none', async () => {
    await select('split');
    expect(field('type').value).toBe('fork');
    expect(field('name')).toBeNull();
  });

  it('changes a type that loses nothing without a question', async () => {
    await select('check');
    await oneUndoStep(() => change('type', 'decision'));
    expect(node('check')).toMatchObject({ type: 'decision', name: 'Check' });
    expect(host.questions).toEqual([]);
  });

  it.each([
    ['check', 'fork', 'As fork the node loses its name "Check".'],
    ['check', 'initial', 'As start the node loses its name "Check" and the flow into it.'],
    ['paid', 'final', 'As end the node loses its name "Paid?" and the 2 flows out of it.'],
  ])('asks before %s becomes %s, and Cancel changes nothing', async (id, type, message) => {
    await select(id);
    const before = model();
    const was = node(id).type;
    await change('type', type);

    expect(host.questions.at(-1)?.message).toBe(message);
    expect(model()).toBe(before);
    expect(field('type').value).toBe(was);

    host.answerNext('change');
    await oneUndoStep(() => change('type', type));
    expect(node(id).type).toBe(type);
    expect(node(id).name).toBeUndefined();
  });

  it('asks for the name a node needs to become an action', async () => {
    await select('split');
    const before = model();
    await change('type', 'action');
    expect(model()).toBe(before);
    expect(document.activeElement).toBe(field('new-name'));

    await click('[type="submit"]');
    expect(model()).toBe(before);
    expect(inspector().querySelector('.error')!.textContent!.trim()).toBe(
      'An action needs a name.',
    );

    // Leaving the field is no answer.
    await change('new-name', 'Pack');
    expect(model()).toBe(before);
    await oneUndoStep(() => click('[type="submit"]'));
    expect(node('split')).toMatchObject({ type: 'action', name: 'Pack' });
    expect(field('name').value).toBe('Pack');
    expect(document.activeElement).toBe(field('type'));
  });

  it.each(['the button', 'Escape'])('keeps the type after Cancel with %s', async (way) => {
    await select('split');
    const before = model();
    await change('type', 'action');
    field('new-name').value = 'Pack';
    if (way === 'Escape') {
      field('new-name').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
      await settle();
    } else await click('[data-action="keep-type"]');

    expect(model()).toBe(before);
    expect(field('new-name')).toBeNull();
    expect(field('type').value).toBe('fork');
    expect(inspector()).not.toBeNull();
  });

  it('drops the question for a name when another node is selected', async () => {
    await select('split');
    await change('type', 'action');
    await select('join');
    expect(field('new-name')).toBeNull();
    expect(field('type').value).toBe('fork');
  });

  it('lists the flows out of a decision and edits their guards', async () => {
    await select('paid');
    const labels = [...inspector().querySelectorAll('.field > span')].map((s) =>
      s.textContent!.trim(),
    );
    expect(labels).toContain('Guard to Fork (split)');
    expect(labels).toContain('Guard to End');
    expect(field('guard-yes').value).toBe('paid');

    await oneUndoStep(() => change('guard-no', ' not paid '));
    expect(flow('no').guard).toBe('not paid');
    await oneUndoStep(() => change('guard-yes', ''));
    expect(flow('yes').guard).toBeUndefined();
    expect(flowIds()).toEqual(['begin', 'then', 'yes', 'no']);
  });

  it('edits the ends and the guard of a flow and offers only ends that are allowed', async () => {
    await select('then');
    expect(options('from')).toEqual(['Start', 'Check', 'Paid?', 'Fork (split)', 'Fork (join)']);
    expect(options('to')).toEqual(['Check', 'Paid?', 'Fork (split)', 'Fork (join)', 'End']);

    await oneUndoStep(() => change('from', 'split'));
    await oneUndoStep(() => change('to', 'done'));
    await oneUndoStep(() => change('guard', 'late'));
    expect(flow('then')).toEqual({ id: 'then', from: 'split', to: 'done', guard: 'late' });
  });

  it('leaves what nobody typed in as it is', async () => {
    document_.store.apply(() => ({
      ...model(),
      flows: model().flows.map((f) => (f.id === 'yes' ? { ...f, guard: 'a\nb' } : f)),
    }));
    await select('yes');
    const before = model();
    // As saving with the keyboard does.
    field('guard').dispatchEvent(new Event('change'));
    await settle();
    expect(model()).toBe(before);
  });

  it('keeps the focus while typing', async () => {
    await select('paid');
    for (const name of ['name', 'guard-yes']) {
      const input = field(name);
      input.focus();
      await change(name, 'other');
      expect(field(name)).toBe(input);
      expect(document.activeElement).toBe(input);
    }
  });

  it('counts several elements and names the diagram without a selection', async () => {
    const heading = () => inspector().querySelector('h2')!.textContent;
    expect(heading()).toBe('Order');
    await select('check', 'then');
    expect(heading()).toBe('2 elements');
  });

  it('keeps what it announces off the screen', () => {
    const status = inspector().querySelector('.announcement')!;
    const { position, width, overflow } = getComputedStyle(status);
    expect({ position, width, overflow }).toEqual({
      position: 'absolute',
      width: '1px',
      overflow: 'hidden',
    });
  });

  describe('lanes', () => {
    const lanes = () => model().lanes?.map(({ id, name }) => `${id} ${name}`);
    const said = () => inspector().querySelector('.announcement')!.textContent!.trim();
    const names = () =>
      [...inspector().querySelectorAll<HTMLInputElement>('[name=lane-name]')].map((i) => i.value);
    const button = (label: string) =>
      inspector().querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!;
    const press = async (label: string) => {
      button(label).focus();
      button(label).click();
      await settle();
    };
    const add = async (name: string) => {
      field('new-lane').value = name;
      await click('[type="submit"]');
    };
    const rename = async (at: number, name: string) => {
      const input = inspector().querySelectorAll<HTMLInputElement>('[name=lane-name]')[at]!;
      input.value = name;
      input.dispatchEvent(new Event('change'));
      await settle();
    };
    const laned = async () => {
      document_.store.apply(() => ({
        ...model(),
        lanes: [
          { id: 'sales', name: 'Sales' },
          { id: 'stock', name: 'Stock' },
          { id: 'post', name: 'Post' },
        ],
        nodes: model().nodes.map((n) => (n.id === 'check' ? { ...n, lane: 'sales' } : n)),
      }));
      await settle();
    };

    it('adds a lane as the last one, and keeps the focus in the emptied field', async () => {
      expect(names()).toEqual([]);
      await oneUndoStep(() => add('  Sales '));
      expect(lanes()).toEqual(['sales Sales']);
      expect(field('new-lane').value).toBe('');
      expect(document.activeElement).toBe(field('new-lane'));
      expect(said()).toBe('Lane Sales added');

      await add('Stock');
      expect(names()).toEqual(['Sales', 'Stock']);
    });

    it('adds no lane without a name', async () => {
      const before = model();
      await add('   ');
      expect(model()).toBe(before);
      expect(said()).toBe('');
    });

    it('renames a lane, and gives an emptied field its name back', async () => {
      await laned();
      await oneUndoStep(() => rename(0, ' Shop '));
      expect(lanes()![0]).toBe('sales Shop');
      expect(said()).toBe('Lane Sales renamed to Shop');

      const before = model();
      await rename(0, '  ');
      expect(model()).toBe(before);
      expect(names()[0]).toBe('Shop');
    });

    it('moves a lane up and down, with the focus on what moves it on', async () => {
      await laned();
      expect(button('Move Sales up').disabled).toBe(true);
      expect(button('Move Post down').disabled).toBe(true);

      await oneUndoStep(() => press('Move Post up'));
      expect(names()).toEqual(['Sales', 'Post', 'Stock']);
      await press('Move Post down');
      // At the end the button is disabled.
      expect(names()).toEqual(['Sales', 'Stock', 'Post']);
      expect(document.activeElement).toBe(button('Move Post up'));
      expect(said()).toBe('Lane Post moved down, now 3 of 3');

      await press('Move Post up');
      expect(document.activeElement).toBe(button('Move Post up'));
      await press('Move Post up');
      expect(document.activeElement).toBe(button('Move Post down'));
      expect(said()).toBe('Lane Post moved up, now 1 of 3');
    });

    it('removes a lane and keeps its nodes', async () => {
      await laned();
      const nodes = model().nodes.length;
      await oneUndoStep(() => press('Remove Sales'));
      expect(model().nodes).toHaveLength(nodes);
      expect(node('check').lane).toBeUndefined();
      expect(said()).toBe('Lane Sales removed, its node is kept');
      expect(document.activeElement).toBe(button('Remove Stock'));

      await press('Remove Post');
      expect(said()).toBe('Lane Post removed');
      expect(document.activeElement).toBe(button('Remove Stock'));
      await press('Remove Stock');
      expect(model().lanes).toBeUndefined();
      expect(document.activeElement).toBe(field('new-lane'));
    });

    it('tells lanes of the same name apart', async () => {
      await add('Sales');
      await add('Sales');
      expect(button('Remove Sales (sales)')).not.toBeNull();
      expect(button('Remove Sales (sales-2)')).not.toBeNull();
    });

    it('changes nothing in a locked document', async () => {
      await laned();
      const unlock = document_.store.lock();
      const before = model();
      await press('Remove Sales');
      await press('Move Post up');
      await rename(0, 'Shop');
      await add('New');
      expect(names()).toEqual(['Sales', 'Stock', 'Post']);
      expect(field('new-lane').value).toBe('New');
      await select('check');
      await change('lane', 'stock');
      expect(field('lane').value).toBe('sales');
      expect(model()).toBe(before);
      expect(said()).toBe('');
      unlock();
    });

    it('sets the lane of a node, also to none', async () => {
      await laned();
      await select('check');
      expect(options('lane')).toEqual(['None', 'Sales', 'Stock', 'Post']);
      expect(field('lane').value).toBe('sales');
      field('lane').focus();

      await oneUndoStep(() => change('lane', 'stock'));
      expect(node('check').lane).toBe('stock');
      expect(said()).toBe('Check moved into lane Stock');
      expect(document.activeElement).toBe(field('lane'));

      await oneUndoStep(() => change('lane', ''));
      expect(node('check').lane).toBeUndefined();
      expect(said()).toBe('Check moved out of lane Stock');
    });

    it('offers only "None" in a diagram without lanes', async () => {
      await select('check');
      expect(options('lane')).toEqual(['None']);
    });

    const chosen = () =>
      (field('lane') as unknown as HTMLSelectElement).selectedOptions[0]!.textContent!.trim();

    it('sets the lane of all selected nodes in one step', async () => {
      await laned();
      await select('check', 'paid', 'then');
      expect(chosen()).toBe('Mixed');

      await oneUndoStep(() => change('lane', 'post'));
      expect([node('check').lane, node('paid').lane]).toEqual(['post', 'post']);
      expect(field('lane').value).toBe('post');
      expect(said()).toBe('Check and Paid? moved into lane Post');

      document_.store.undo();
      await settle();
      expect(chosen()).toBe('Mixed');

      // A locked document keeps the choice.
      const unlock = document_.store.lock();
      await change('lane', 'post');
      expect(chosen()).toBe('Mixed');
      unlock();

      await change('lane', '');
      expect([node('check').lane, node('paid').lane]).toEqual([undefined, undefined]);
      expect(chosen()).toBe('None');
    });

    it('takes a lane whose id is that of no entry of the choice', async () => {
      await add('Mixed');
      await select('check', 'paid');
      await change('lane', 'mixed');
      expect([node('check').lane, node('paid').lane]).toEqual(['mixed', 'mixed']);
      expect(chosen()).toBe('Mixed');
    });

    it('offers no lane for flows alone', async () => {
      await select('then', 'yes');
      expect(field('lane')).toBeNull();
    });

    it('shows an unknown lane without changing it', async () => {
      document_.store.apply(() => ({
        ...model(),
        nodes: model().nodes.map((n) => (n.id === 'check' ? { ...n, lane: 'gone' } : n)),
      }));
      const before = model();
      await select('check');
      expect(field('lane').value).toBe('gone');
      const unknown = field('lane').querySelector<HTMLOptionElement>('[value=gone]')!;
      expect(unknown.disabled).toBe(true);
      expect(unknown.textContent!.trim()).toBe('gone (unknown)');
      expect(model()).toBe(before);

      await change('lane', '');
      expect(node('check').lane).toBeUndefined();
      expect(said()).toBe('Check is in no lane');
    });

    it.each([
      ['refers to the unknown lane', 'check'],
      ['"Paid?" lies in no lane', 'paid'],
    ])('selects the node of the problem that %s', async (message, id) => {
      await laned();
      document_.store.apply(() => ({
        ...model(),
        nodes: model().nodes.map((n) => (n.id === 'check' ? { ...n, lane: 'gone' } : n)),
      }));
      element.querySelector<HTMLElement>('[data-action=problems]')!.click();
      await settle();
      [...element.querySelectorAll<HTMLElement>('cx-problems-menu .finding')]
        .find((finding) => finding.textContent!.includes(message))!
        .click();
      await settle();

      expect(document_.injector.get(Selection).ids()).toEqual([id]);
      expect(field('lane')).not.toBeNull();
    });
  });

  it('colors several nodes at once, shows differing colors as mixed, in one undo step', async () => {
    const selectAll = async (...ids: string[]) => {
      document_.injector.get(Selection).set(ids);
      await settle();
    };
    const colors = () =>
      ['check', 'paid'].map((id) => model().nodes.find((e) => e.id === id)!.color);
    const swatch = (name: string) =>
      inspector().querySelector<HTMLElement>(`cx-color-swatches [aria-label="${name}"]`)!;
    const checked = () =>
      [...inspector().querySelectorAll('cx-color-swatches [aria-checked="true"]')].map((e) =>
        e.getAttribute('aria-label'),
      );
    const label = () =>
      inspector().querySelector('cx-several-color-section .field > span')!.textContent!.trim();
    document_.store.apply((m) => changeActivityNode(m as never, 'check', { color: 'blue' }));

    // A relation among them has no color and does not count.
    await selectAll('check', 'paid', 'then');
    expect(label()).toBe('Color: Mixed');
    expect(checked()).toEqual([]);

    const before = model();
    swatch('red').click();
    await settle();
    expect(colors()).toEqual(['red', 'red']);
    expect(label()).toBe('Color');
    expect(checked()).toEqual(['red']);

    // The color they have already is no further step.
    swatch('red').click();
    await settle();
    document_.store.undo();
    await settle();
    expect(model()).toBe(before);
    expect(label()).toBe('Color: Mixed');

    swatch('Default').click();
    await settle();
    expect(colors()).toEqual([undefined, undefined]);
    expect(checked()).toEqual(['Default']);
  });
});
