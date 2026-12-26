import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  changeClass,
  layoutClassDiagram,
  parseClassDiagram,
  type ClassDiagram,
} from '@gravionlabs/cartouche-uml';
import { CanvasControls } from '../../canvas/canvas-controls';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { classDiagramEditor } from './class-diagram-editor';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const SAMPLE = `kind: class-diagram
version: 1
name: Orders
packages:
  - id: domain
    name: Domain
classes:
  - id: order
    name: Order
    package: domain
    attributes:
      - { visibility: "-", name: total, type: Money }
    methods:
      - { visibility: "+", name: add, params: "line: Line", returns: void }
  - id: line
    name: Line
relations:
  - id: has
    kind: composition
    from: order
    to: line
`;

describe('class inspector', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let document_: OpenDocument;

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(classDiagramEditor),
      ],
    });
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    document_ = await TestBed.inject(DocumentRegistry).open(classDiagramEditor, {
      model: parseClassDiagram(SAMPLE),
      name: 'Orders',
    });
    await settle();
  });

  const model = () => document_.store.model() as ClassDiagram;
  const order = () => model().classes.find((c) => c.id === 'order')!;
  const select = async (...ids: string[]) => {
    document_.injector.get(Selection).set(ids);
    await settle();
  };
  const inspector = () => element.querySelector<HTMLElement>('cx-inspector-frame')!;
  const head = () => [
    inspector().querySelector('.heading .kind')!.textContent!.trim(),
    inspector().querySelector('h2')!.textContent!.trim(),
  ];
  const fields = (name: string) => [
    ...inspector().querySelectorAll<HTMLInputElement>(`[name="${name}"]`),
  ];
  const field = (name: string) => fields(name)[0]!;
  const change = async (name: string, value: string, index = 0) => {
    const input = fields(name)[index]!;
    input.value = value;
    input.dispatchEvent(new Event('change'));
    await settle();
  };
  const click = async (selector: string) => {
    element.querySelector<HTMLElement>(selector)!.click();
    await settle();
  };
  const key = async (target: Element, key: string) => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await settle();
  };
  const addMember = async (line: string) => {
    field('member').value = line;
    await key(field('member'), 'Enter');
  };
  const errors = () =>
    [...inspector().querySelectorAll('.error')].map((error) => error.textContent!.trim());

  it('has no panel while nothing is selected, in the card and the layout menu instead', async () => {
    expect(inspector()).toBeNull();
    expect(element.querySelector<HTMLInputElement>('cx-diagram-details .name')!.value).toBe(
      'Orders',
    );
    await click('cx-diagram-details .toggle');
    expect(element.querySelector('cx-diagram-details textarea')).not.toBeNull();
    await click('[data-action=layout]');
    await click('[data-direction=left-right]');
    await click('[data-action=layout]');
    await click('[data-spacing=compact]');
    expect(model()).toMatchObject({ direction: 'left-right', spacing: 'compact' });

    await select('order');
    expect(inspector()).not.toBeNull();
    await click('cx-inspector-frame .close');
    expect(inspector()).toBeNull();
  });

  it('edits a class', async () => {
    await select('order');
    expect(head()).toEqual(['Class', 'Order']);

    await change('name', 'Purchase');
    await change('stereotype', 'entity');
    await change('package', '');
    field('abstract').click();
    await settle();
    await click('cx-color-swatches [aria-label="red"]');
    await change('notes', 'Root\n\nSecond');

    expect(order()).toMatchObject({
      name: 'Purchase',
      stereotype: 'entity',
      abstract: true,
      color: 'red',
      notes: ['Root', 'Second'],
    });
    expect(order().package).toBeUndefined();
    expect(head()).toEqual(['Abstract class', 'Purchase']);
    await click('cx-color-swatches [aria-label="Default"]');
    expect(order().color).toBeUndefined();

    await change('name', '');
    expect(field('name').value).toBe('Purchase');
  });

  it('adds members from a line with Enter', async () => {
    await select('order');
    await addMember('+name: Type');
    await addMember('+pay(amount: Money): void');

    expect(order().attributes.at(-1)).toEqual({ visibility: '+', name: 'name', type: 'Type' });
    expect(order().methods.at(-1)).toEqual({
      visibility: '+',
      name: 'pay',
      params: 'amount: Money',
      returns: 'void',
    });
    expect(field('member').value).toBe('');
  });

  it('keeps a line that cannot be read and says why', async () => {
    await select('order');
    const before = model();
    await addMember('pay(amount: Money');

    expect(model()).toBe(before);
    expect(field('member').value).toBe('pay(amount: Money');
    expect(errors()).toEqual(['The ")" of the parameters is missing.']);

    field('member').dispatchEvent(new Event('input'));
    await settle();
    expect(errors()).toEqual([]);

    await change('attribute', 'total:');
    expect(model()).toBe(before);
    expect(field('attribute').value).toBe('total:');
    expect(errors()).toEqual(['The type after ":" is missing.']);
  });

  it('takes the words static and abstract in a line, and forgets them with the word', async () => {
    await select('order');
    await change('attribute', '-static total: Money');
    await change('method', '+static abstract add(line: Line): void');
    expect(order().attributes[0]).toMatchObject({ static: true });
    expect(order().methods[0]).toMatchObject({ static: true, abstract: true });
    expect(field('attribute').value).toBe('-static total: Money');
    expect(field('method').value).toBe('+static abstract add(line: Line): void');

    await change('attribute', '-total: Money');
    await change('method', '+abstract add(line: Line): void');
    expect(order().attributes[0]).not.toHaveProperty('static');
    expect(order().methods[0]).not.toHaveProperty('static');
    expect(order().methods[0]).toMatchObject({ abstract: true });

    const before = model();
    await change('attribute', 'abstract total: Money');
    expect(model()).toBe(before);
    expect(errors()).toEqual(['An attribute cannot be abstract, only a method can.']);
  });

  it('changes, moves and removes members', async () => {
    await select('order');
    await change('attribute', '#sum: Money');
    expect(order().attributes).toEqual([{ visibility: '#', name: 'sum', type: 'Money' }]);

    await change('attribute', 'sum()');
    expect(order().attributes).toEqual([]);
    expect(order().methods.map((m) => m.name)).toEqual(['add', 'sum']);

    await click('cx-inspector-frame [aria-label="Remove add"]');
    expect(order().methods.map((m) => m.name)).toEqual(['sum']);
    document_.store.undo();
    await settle();
    expect(fields('method').map((input) => input.value)).toEqual([
      '+add(line: Line): void',
      '+sum()',
    ]);
  });

  it('adds, changes, moves and removes the values of an enumeration, one undo step each', async () => {
    await select('order');
    expect(fields('new-value')).toHaveLength(0);
    await change('stereotype', 'enumeration');

    for (const value of ['OPEN', 'PAID']) {
      field('new-value').value = value;
      await key(field('new-value'), 'Enter');
    }
    expect(order().values).toEqual(['OPEN', 'PAID']);
    expect(field('new-value').value).toBe('');

    await change('value', 'NEW');
    expect(order().values).toEqual(['NEW', 'PAID']);
    await change('value', '');
    expect(field('value').value).toBe('NEW');

    await click('cx-inspector-frame [aria-label="Move NEW down"]');
    expect(order().values).toEqual(['PAID', 'NEW']);
    await click('cx-inspector-frame [aria-label="Move NEW up"]');
    expect(order().values).toEqual(['NEW', 'PAID']);
    await click('cx-inspector-frame [aria-label="Remove NEW"]');
    expect(order().values).toEqual(['PAID']);

    for (const expected of [
      ['NEW', 'PAID'],
      ['PAID', 'NEW'],
      ['NEW', 'PAID'],
      ['OPEN', 'PAID'],
    ]) {
      document_.store.undo();
      await settle();
      expect(order().values).toEqual(expected);
    }
  });

  it('shows the values of a class that is no enumeration, so that they can be removed', async () => {
    document_.store.apply((diagram) => ({
      ...(diagram as ClassDiagram),
      classes: (diagram as ClassDiagram).classes.map((c) =>
        c.id === 'order' ? { ...c, values: ['A'] } : c,
      ),
    }));
    await select('order');
    expect(fields('value').map((input) => input.value)).toEqual(['A']);
  });

  it('folds a section, which shows how many entries it has', async () => {
    await select('order');
    const toggle = [...inspector().querySelectorAll('cx-inspector-section button')].find((button) =>
      button.textContent!.includes('Members'),
    ) as HTMLButtonElement;
    expect(toggle.querySelector('.count')!.textContent).toBe('2');

    toggle.click();
    await settle();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(fields('attribute')).toHaveLength(0);
  });

  it('edits a relation', async () => {
    await select('has');
    expect(head()).toEqual(['Composition', 'Order → Line']);

    await change('kind', 'aggregation');
    await change('label', 'lines');
    await change('multiplicity-from', '1');
    await change('multiplicity-to', '0..*');
    await change('from', 'line');
    await change('to', 'order');

    expect(model().relations[0]).toEqual({
      id: 'has',
      kind: 'aggregation',
      from: 'line',
      to: 'order',
      label: 'lines',
      multiplicity: { from: '1', to: '0..*' },
    });
  });

  it('says what is navigable and forgets it with another kind, in one undo step', async () => {
    await select('has');
    expect(fields('navigable')).toHaveLength(0);
    await change('kind', 'association');
    expect(
      [...field('navigable').querySelectorAll('option')].map((o) => o.textContent!.trim()),
    ).toEqual(['Not specified', 'To Line', 'To Order', 'Both ways']);

    for (const value of ['to', 'from', 'both']) {
      await change('navigable', value);
      expect(model().relations[0]!.navigable).toBe(value);
    }
    await change('navigable', '');
    expect(model().relations[0]).not.toHaveProperty('navigable');

    await change('navigable', 'to');
    await change('kind', 'composition');
    expect(model().relations[0]).not.toHaveProperty('navigable');
    expect(fields('navigable')).toHaveLength(0);

    document_.store.undo();
    await settle();
    expect(model().relations[0]).toMatchObject({ kind: 'association', navigable: 'to' });
  });

  it('edits a package', async () => {
    await select('domain');
    expect(head()).toEqual(['Package', 'Domain']);

    await change('name', 'Core');
    await change('layer', 'domain');
    await change('description', 'The heart.');

    expect(model().packages[0]).toMatchObject({
      name: 'Core',
      layer: 'domain',
      description: 'The heart.',
    });
  });

  it('deletes with the button at the bottom, one or several', async () => {
    await select('has');
    await click('cx-inspector-frame .footer .danger');
    expect(model().relations).toEqual([]);
    expect(inspector()).toBeNull();

    await select('order', 'line');
    expect(head()).toEqual(['Selection', '2 elements']);
    await click('cx-inspector-frame .footer .danger');
    expect(model().classes).toEqual([]);
  });

  it('commits a field before a press elsewhere and before saving', async () => {
    await select('order');
    const name = field('name');
    let changes = 0;
    name.addEventListener('change', () => changes++);
    name.value = 'Purchase';
    name.dispatchEvent(
      new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true }),
    );
    expect(changes).toBe(1);
    expect(order().name).toBe('Purchase');

    name.focus();
    element.querySelector('f-flow')!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(document.activeElement).not.toBe(name);
  });

  it('renames a class and a package in place with F2', async () => {
    const rename = () => element.querySelector<HTMLInputElement>('cx-class-canvas .rename');

    await select('order');
    await key(document.body, 'F2');
    expect(rename()!.value).toBe('Order');
    expect(document.activeElement).toBe(rename());
    rename()!.value = 'Purchase';
    await key(rename()!, 'Enter');
    expect(order().name).toBe('Purchase');
    expect(rename()).toBeNull();
    expect(document.activeElement).toBe(element.querySelector('f-flow'));

    await key(document.body, 'F2');
    rename()!.value = 'Nothing';
    await key(rename()!, 'Escape');
    expect(order().name).toBe('Purchase');
    expect(rename()).toBeNull();
    expect(document.activeElement).toBe(element.querySelector('f-flow'));

    await select('domain');
    await key(document.body, 'F2');
    rename()!.value = 'Core';
    rename()!.dispatchEvent(new Event('blur'));
    await settle();
    expect(model().packages[0]!.name).toBe('Core');
  });

  it('brings a class into view before its name is edited, without scrolling to the field', async () => {
    const canvas = document_.injector.get(CanvasControls).canvas()!;
    const reveal = vi.spyOn(canvas, 'reveal');
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    await select('order');

    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }));

    // At once and without motion, unlike the reveal of the selection before.
    expect(reveal).toHaveBeenLastCalledWith(
      layoutClassDiagram(model()).elements.get('order'),
      false,
    );
    expect(element.querySelector('cx-class-canvas .rename')).toBeNull();
    await settle();
    const rename = element.querySelector<HTMLInputElement>('cx-class-canvas .rename')!;
    expect(document.activeElement).toBe(rename);
    await key(rename, 'Escape');
    expect(focus.mock.calls).toEqual([[{ preventScroll: true }], [{ preventScroll: true }]]);
    focus.mockRestore();
  });

  it('leaves F2 to a text that is being edited', async () => {
    await select('order');
    const text = element.appendChild(document.createElement('div'));
    text.setAttribute('contenteditable', 'true');
    const line = text.appendChild(document.createElement('div'));

    await key(line, 'F2');

    expect(element.querySelector('cx-class-canvas .rename')).toBeNull();
  });

  it('keeps the name typed on the canvas when the file is saved', async () => {
    await select('order');
    await key(document.body, 'F2');
    const rename = element.querySelector<HTMLInputElement>('cx-class-canvas .rename')!;
    rename.value = 'Purchase';
    const save = new KeyboardEvent('keydown', {
      key: 's',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    rename.dispatchEvent(save);
    await settle();

    expect(order().name).toBe('Purchase');
    expect(save.defaultPrevented).toBe(true);
  });

  it('adds a class and a package from the toolbar, each selected', async () => {
    await click('cx-editor-toolbar [data-action="add-class"]');
    expect(model().classes.map((c) => c.name)).toEqual(['Order', 'Line', 'Class']);
    expect(head()).toEqual(['Class', 'Class']);

    await click('cx-editor-toolbar [data-action="add-package"]');
    expect(model().packages.map((p) => p.name)).toEqual(['Domain', 'Package']);
    expect(head()).toEqual(['Package', 'Package']);
  });

  it('brings an added class into view once it is drawn, beside the inspector', async () => {
    const controls = document_.injector.get(CanvasControls);
    const canvas = controls.canvas()!;
    const reveal = vi.spyOn(canvas, 'reveal');
    const later = vi.spyOn(canvas, 'revealWhenDrawn');
    await select('order');
    vi.spyOn(inspector(), 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ x: 700, width: 300, height: 600 }),
    );
    expect(controls.covered()).toHaveLength(1);

    await click('cx-editor-toolbar [data-action="add-class"]');

    const added = model().classes.at(-1)!.id;
    const rect = layoutClassDiagram(model()).elements.get(added);
    expect(later).toHaveBeenCalledWith(rect);
    // Drawn two frames on, which a busy machine may reach after `settle`.
    await vi.waitFor(() => expect(reveal).toHaveBeenCalledWith(rect, false), { timeout: 4000 });
  });

  it('lays out anew as one undo step', async () => {
    const anew = () => element.querySelector<HTMLElement>('[data-layout=anew]')!;
    await click('[data-action=layout]');
    expect(anew().getAttribute('aria-disabled')).toBe('true');

    document_.store.apply(() => ({
      ...model(),
      classes: model().classes.map((c, i) => ({ ...c, position: { x: i * 500, y: 40 } })),
    }));
    await settle();
    const placed = model();
    expect(anew().getAttribute('aria-disabled')).toBeNull();
    await click('[data-layout=anew]');

    expect(model().classes.every((c) => c.position === undefined)).toBe(true);
    document_.store.undo();
    expect(model()).toBe(placed);
  });

  it('colors several classes at once, shows differing colors as mixed, in one undo step', async () => {
    const selectAll = async (...ids: string[]) => {
      document_.injector.get(Selection).set(ids);
      await settle();
    };
    const colors = () =>
      ['order', 'line'].map((id) => model().classes.find((e) => e.id === id)!.color);
    const swatch = (name: string) =>
      inspector().querySelector<HTMLElement>(`cx-color-swatches [aria-label="${name}"]`)!;
    const checked = () =>
      [...inspector().querySelectorAll('cx-color-swatches [aria-checked="true"]')].map((e) =>
        e.getAttribute('aria-label'),
      );
    const label = () =>
      inspector().querySelector('cx-several-color-section .field > span')!.textContent!.trim();
    document_.store.apply((m) => changeClass(m as never, 'order', { color: 'blue' }));

    // A relation among them has no color and does not count.
    await selectAll('order', 'line', 'has');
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

  it('puts several classes into a package at once, in one undo step', async () => {
    const within = () => model().classes.map((c) => c.package);
    const chosen = () => (field('package') as unknown as HTMLSelectElement).selectedOptions[0]!;

    await select('order', 'line', 'has');
    expect(chosen().textContent!.trim()).toBe('Mixed');
    expect(chosen().disabled).toBe(true);

    const before = model();
    await change('package', 'domain');
    expect(within()).toEqual(['domain', 'domain']);
    expect(chosen().textContent!.trim()).toBe('Domain');

    document_.store.undo();
    await settle();
    expect(model()).toBe(before);
    expect(chosen().textContent!.trim()).toBe('Mixed');

    await change('package', '');
    expect(within()).toEqual([undefined, undefined]);
    expect(chosen().textContent!.trim()).toBe('None');
  });

  it('offers neither color nor package for a selection without classes', async () => {
    await select('domain', 'has');
    expect(inspector().querySelector('cx-color-swatches')).toBeNull();
    expect(fields('package')).toEqual([]);
    expect(inspector().textContent).toContain('Select one element to edit it.');
  });
});
