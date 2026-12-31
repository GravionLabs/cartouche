import { THEMES } from '@gravionlabs/cartouche-uml';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CartoucheDiagramElement,
  defineCartoucheDiagram,
  type DiagramSelectDetail,
} from './element';
import type { ViewerError } from './load';
import {
  activities,
  c4,
  components,
  classes,
  deployment,
  entities,
  dataFlow,
  flowchart,
  mindMap,
  sequence,
  states,
  useCases,
} from './testing';

defineCartoucheDiagram();

const create = (attributes: Record<string, string> = {}) => {
  const element = document.createElement('cartouche-diagram') as CartoucheDiagramElement;
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  document.body.append(element);
  return element;
};
const next = <T = unknown>(element: Element, type: string) =>
  new Promise<T>((resolve) =>
    element.addEventListener(type, (event) => resolve((event as CustomEvent<T>).detail), {
      once: true,
    }),
  );
const loaded = async (attributes: Record<string, string>) => {
  const element = create(attributes);
  await next(element, 'load');
  return element;
};
const find = <T extends Element = HTMLElement>(element: Element, selector: string) =>
  element.shadowRoot!.querySelector<T & HTMLElement>(selector)!;
const hit = (element: Element, id: string) =>
  find<SVGGElement>(element, `[data-element-id="${id}"]`);
const status = (element: Element) => find(element, '.status').textContent;
const transform = (element: Element) => find(element, '.stage').style.transform;
/** jsdom has no layout: says how large the viewport is. */
const size = (element: Element, width = 400, height = 300) => {
  const viewport = find(element, '.viewport');
  Object.defineProperty(viewport, 'clientWidth', { value: width, configurable: true });
  Object.defineProperty(viewport, 'clientHeight', { value: height, configurable: true });
  return viewport;
};
const key = (target: Element, name: string) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, composed: true }));
const click = (target: Element) =>
  target.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail: 1 }));
const pointer = (target: Element, type: string, id: number, x: number, y: number) =>
  target.dispatchEvent(
    Object.assign(
      new MouseEvent(type, { bubbles: true, composed: true, clientX: x, clientY: y, button: 0 }),
      { pointerId: id },
    ),
  );
const scale = (element: Element) => Number(/scale\(([\d.]+)\)/.exec(transform(element))![1]);

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe('loading', () => {
  it('draws the text of a diagram of each kind in its shadow root and fires load', async () => {
    for (const [source, kind, label] of [
      [classes, 'class-diagram', 'class diagram: Shop'],
      [sequence, 'sequence-diagram', 'sequence diagram: Order'],
      [entities, 'er-diagram', 'entity-relationship diagram: Shop'],
      [states, 'state-diagram', 'state diagram: Order'],
      [activities, 'activity-diagram', 'activity diagram: Order'],
      [components, 'component-diagram', 'component diagram: Shop'],
      [useCases, 'use-case-diagram', 'use case diagram: Shop'],
      [c4, 'c4-diagram', 'C4 diagram: Shop'],
      [mindMap, 'mindmap', 'Mind map: Product launch'],
      [flowchart, 'flowchart', 'Flowchart: Order'],
      [dataFlow, 'data-flow-diagram', 'Data flow diagram: Order'],
    ] as const) {
      const element = create({ source });
      expect(await next(element, 'load')).toEqual({ kind });
      expect(element.querySelector('svg')).toBeNull();
      expect(find(element, 'svg.drawing')).not.toBeNull();
      expect(find(element, '.viewport').getAttribute('aria-label')).toBe(label);
    }
  });

  it('draws the numbers of the messages of a numbered sequence diagram', async () => {
    const element = create();
    element.source = sequence.replace('participants:', 'numbered: true\nparticipants:');
    await next(element, 'load');

    const drawn = find(element, '.stage').textContent;
    expect(drawn).toContain('1. place order');
    expect(drawn).toContain('2. confirmed');
  });

  it('fetches src, and source wins over it', async () => {
    const fetched = vi.fn<(url: string) => Promise<Response>>(async () => new Response(classes));
    vi.stubGlobal('fetch', fetched);
    const element = create({ src: '/shop.uml.yaml' });
    expect(await next(element, 'load')).toEqual({ kind: 'class-diagram' });
    expect(fetched).toHaveBeenCalledWith('/shop.uml.yaml', expect.anything());

    element.source = sequence;
    expect(await next(element, 'load')).toEqual({ kind: 'sequence-diagram' });
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it('takes properties set before the element was defined', async () => {
    const element = document.createElement('cartouche-diagram') as CartoucheDiagramElement;
    Object.defineProperty(element, 'source', {
      value: classes,
      writable: true,
      enumerable: true,
      configurable: true,
    });
    const load = next(element, 'load');
    document.body.append(element);
    await load;
    expect(element.getAttribute('source')).toBe(classes);
  });

  it.each([
    ['an HTTP error', async () => new Response('', { status: 404 }), 'load', 'HTTP 404'],
    ['no answer', async () => Promise.reject(new TypeError('offline')), 'load', 'loaded'],
    ['another file', async () => new Response('a: 1'), 'read', 'could not be read'],
    ['broken YAML', async () => new Response('kind: [\n\n'), 'read', 'could not be read'],
  ])('shows a short message for %s', async (_, answer, reason, message) => {
    vi.stubGlobal('fetch', vi.fn(answer));
    const element = create({ src: '/x.uml.yaml' });
    const error = await next<ViewerError>(element, 'error');
    expect(error.reason).toBe(reason);
    expect(status(element)).toContain(message);
    expect(status(element)!.length).toBeLessThan(260);
    expect(find(element, '.status').getAttribute('role')).toBe('alert');
    expect(element.shadowRoot!.querySelector('svg')).toBeNull();
  });

  it('cannot be made to run a script by the content of a file', async () => {
    const hostile = `"><script>alert(1)</script><img src=x onerror=alert(1)> fill=\\"#202127\\"`;
    const source = [
      'kind: class-diagram',
      'version: 1',
      `name: '${hostile}'`,
      'packages: []',
      'classes:',
      `  - id: a`,
      `    name: '${hostile}'`,
      `    notes: ['${hostile}']`,
      'relations:',
      `  - { id: r, kind: association, from: a, to: a, label: '${hostile}' }`,
    ].join('\n');
    const element = await loaded({ source });
    const root = element.shadowRoot!;
    expect(root.querySelectorAll('script, img, foreignObject')).toHaveLength(0);
    for (const node of root.querySelectorAll('*')) {
      expect(node.getAttributeNames().filter((name) => name.startsWith('on'))).toEqual([]);
    }
    expect(find(element, 'svg.drawing').textContent).toContain('<script>');

    element.source = `kind: '<img src=x onerror=alert(1)>'`;
    await next(element, 'error');
    expect(root.querySelector('img')).toBeNull();
  });

  it('keeps only the newest of two loads', async () => {
    let answer!: (response: Response) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((resolve) => (answer = resolve))),
    );
    const element = create({ src: '/slow.uml.yaml' });
    await Promise.resolve();
    expect(status(element)).toBe('Loading…');
    element.source = sequence;
    await next(element, 'load');
    answer(new Response(classes));
    await new Promise((resolve) => setTimeout(resolve));
    expect(find(element, '.viewport').getAttribute('aria-label')).toBe('sequence diagram: Order');
  });
});

describe('a fetcher of its own', () => {
  it('loads src with it', async () => {
    const element = create({ src: '/shop.uml.yaml' });
    const fetcher = vi.fn<NonNullable<typeof element.fetcher>>(async () => classes);
    element.fetcher = fetcher;
    await next(element, 'load');

    expect(fetcher).toHaveBeenCalledWith('/shop.uml.yaml', expect.any(AbortSignal));
    expect(hit(element, 'order')).not.toBeNull();
  });

  it('keeps one that was set before the element was upgraded', async () => {
    const elsewhere = document.implementation.createHTMLDocument();
    const element = elsewhere.createElement('cartouche-diagram') as CartoucheDiagramElement;
    element.setAttribute('src', '/shop.uml.yaml');
    element.fetcher = async () => classes;

    document.body.append(element);
    await next(element, 'load');

    expect(hit(element, 'order')).not.toBeNull();
  });

  it('shows the status of its rejection', async () => {
    const element = create({ src: '/shop.uml.yaml' });
    element.fetcher = () => Promise.reject(Object.assign(new Error('no'), { status: 401 }));

    const detail = await next(element, 'error');

    expect(detail).toMatchObject({ reason: 'load', status: 401 });
    expect(status(element)).toBe('The diagram could not be loaded (HTTP 401).');
  });
});

describe('zoom and pan', () => {
  const ready = async () => {
    const element = await loaded({ source: classes });
    const viewport = size(element);
    element.fit();
    return { element, viewport };
  };

  it('fits, and zooms with the buttons and the keys', async () => {
    const { element, viewport } = await ready();
    const fitted = transform(element);
    find(element, '[data-action="zoom-in"]').click();
    expect(scale(element)).toBeGreaterThan(Number(/scale\(([\d.]+)\)/.exec(fitted)![1]));
    find(element, '[data-action="zoom-out"]').click();
    key(viewport, '+');
    key(viewport, 'ArrowLeft');
    expect(transform(element)).not.toBe(fitted);
    key(viewport, '0');
    expect(transform(element)).toBe(fitted);
  });

  it('zooms with the wheel', async () => {
    const { element, viewport } = await ready();
    const before = scale(element);
    const event = new WheelEvent('wheel', { deltaY: -100, cancelable: true });
    viewport.dispatchEvent(event);
    expect(scale(element)).toBeGreaterThan(before);
    expect(event.defaultPrevented).toBe(true);
  });

  it('pans by dragging, without picking what is under the pointer', async () => {
    const { element, viewport } = await ready();
    const before = transform(element);
    const target = hit(element, 'order');
    pointer(target, 'pointerdown', 1, 10, 10);
    pointer(viewport, 'pointermove', 1, 60, 30);
    pointer(viewport, 'pointerup', 1, 60, 30);
    click(target);
    expect(transform(element)).not.toBe(before);
    expect(element.selection).toBeNull();
  });

  it('zooms with two fingers', async () => {
    const { element, viewport } = await ready();
    const before = scale(element);
    pointer(viewport, 'pointerdown', 1, 100, 100);
    pointer(viewport, 'pointerdown', 2, 200, 100);
    pointer(viewport, 'pointermove', 2, 300, 100);
    expect(scale(element)).toBeCloseTo(before * 2);
    pointer(viewport, 'pointerup', 1, 100, 100);
    pointer(viewport, 'pointerup', 2, 300, 100);
  });

  it('brings an element with the focus into view', async () => {
    const { element, viewport } = await ready();
    for (let i = 0; i < 20; i++) key(viewport, 'ArrowLeft');
    const away = transform(element);
    hit(element, 'order').focus();
    expect(transform(element)).not.toBe(away);
  });

  it('does not move the view for the focus of a pointer press, so that it picks', async () => {
    const { element, viewport } = await ready();
    for (let i = 0; i < 20; i++) key(viewport, 'ArrowLeft');
    const away = transform(element);
    const target = hit(element, 'order');
    // jsdom matches `:focus-visible` for every focus; a browser does not for one from a pointer.
    const matches = target.matches.bind(target);
    vi.spyOn(target, 'matches').mockImplementation(
      (selector) => selector !== ':focus-visible' && matches(selector),
    );
    pointer(target, 'pointerdown', 1, 10, 10);
    target.focus();
    expect(element.shadowRoot!.activeElement).toBe(target);
    expect(transform(element)).toBe(away);
    pointer(target, 'pointerup', 1, 10, 10);
    click(target);
    expect(element.selection).toBe('order');
  });
});

describe('events', () => {
  it('keeps load and error on the element, and lets select bubble', async () => {
    const seen: string[] = [];
    const listener = (event: Event) => seen.push(event.type);
    for (const type of ['load', 'error', 'select']) document.body.addEventListener(type, listener);
    const element = await loaded({ source: classes });
    click(hit(element, 'order'));
    element.source = 'a: 1';
    await next(element, 'error');
    for (const type of ['load', 'error', 'select'])
      document.body.removeEventListener(type, listener);
    expect(seen).toEqual(['select']);
  });
});

describe('selection', () => {
  it('picks with a click, Enter and Space, clears, and raises select', async () => {
    const element = await loaded({ source: classes });
    const selected: DiagramSelectDetail['selection'][] = [];
    element.addEventListener('select', (event) =>
      selected.push((event as CustomEvent<DiagramSelectDetail>).detail.selection),
    );
    click(hit(element, 'order').firstElementChild!);
    expect(element.selection).toBe('order');
    expect(hit(element, 'order').getAttribute('aria-pressed')).toBe('true');
    // Strict: the detail says what was picked, and nothing of the model of the viewer.
    expect(selected[0]).toStrictEqual({ id: 'order', path: ['classes', 0] });

    key(hit(element, 'item'), 'Enter');
    expect(element.selection).toBe('item');
    key(hit(element, 'item'), ' ');
    expect(element.selection).toBeNull();
    key(hit(element, 'has'), 'Enter');
    key(hit(element, 'has'), 'Escape');
    expect(selected.map((s) => s?.id ?? null)).toEqual(['order', 'item', null, 'has', null]);
  });

  it('picks a package that lies in another, and what lies in that', async () => {
    const source = classes.replace(
      '  - { id: sales, name: Sales }',
      '  - { id: sales, name: Sales, parent: shop }\n  - { id: shop, name: Shop }',
    );
    const element = await loaded({ source });

    // From back to front: the later one takes the click.
    const ids = [...element.shadowRoot!.querySelectorAll('[data-element-id]')].map((e) =>
      e.getAttribute('data-element-id'),
    );
    expect(ids.filter((id) => ['shop', 'sales', 'order'].includes(id!))).toEqual([
      'shop',
      'sales',
      'order',
    ]);
    click(hit(element, 'sales').firstElementChild!);
    expect(element.selection).toBe('sales');
  });

  it('picks a class inside a frame, the frame beside it and a note', async () => {
    const source = `${classes}annotations:
  - { id: phase, type: frame, name: Phase 1, around: [order, item] }
  - { id: why, type: note, text: Because., to: order }
`;
    const element = await loaded({ source });

    // From back to front: the later one takes the click.
    const ids = [...element.shadowRoot!.querySelectorAll('[data-element-id]')].map((e) =>
      e.getAttribute('data-element-id'),
    );
    expect([ids[0], ids.at(-1)]).toEqual(['phase', 'why']);
    click(hit(element, 'order').firstElementChild!);
    expect(element.selection).toBe('order');
    click(hit(element, 'phase').firstElementChild!);
    expect(element.selection).toBe('phase');
    expect(hit(element, 'phase').getAttribute('aria-label')).toBe('frame Phase 1');
    expect(hit(element, 'why').getAttribute('aria-label')).toBe('note Because.');
  });

  it('can be set from outside without an event', async () => {
    const element = await loaded({ source: sequence });
    const listener = vi.fn<(event: Event) => void>();
    element.addEventListener('select', listener);
    element.selection = 'place';
    expect(hit(element, 'place').getAttribute('aria-pressed')).toBe('true');
    expect(listener).not.toHaveBeenCalled();
  });

  it('keeps a selection set before the diagram is loaded', async () => {
    const element = document.createElement('cartouche-diagram') as CartoucheDiagramElement;
    element.source = classes;
    element.selection = 'order';
    const load = next(element, 'load');
    document.body.append(element);
    await load;
    expect(element.selection).toBe('order');
    expect(hit(element, 'order').getAttribute('aria-pressed')).toBe('true');
  });

  it('keeps a selection set before the element was defined', async () => {
    const element = document.createElement('cartouche-diagram') as CartoucheDiagramElement;
    for (const [name, value] of [
      ['source', classes],
      ['selection', 'item'],
    ]) {
      Object.defineProperty(element, name!, {
        value,
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }
    const load = next(element, 'load');
    document.body.append(element);
    await load;
    expect(hit(element, 'item').getAttribute('aria-pressed')).toBe('true');
  });

  it('drops an id the diagram does not have, and the selection of a replaced drawing', async () => {
    const element = await loaded({ source: classes, id: 'x' });
    element.selection = 'order';
    element.source = sequence;
    expect(element.selection).toBeNull();
    element.selection = 'place';
    await next(element, 'load');
    expect(hit(element, 'place').getAttribute('aria-pressed')).toBe('true');

    element.source = classes;
    element.selection = 'nothing';
    await next(element, 'load');
    expect(element.selection).toBeNull();
  });

  it('names the elements and puts lines over what they cross', async () => {
    const element = await loaded({ source: classes });
    const labels = [...element.shadowRoot!.querySelectorAll('.hit')].map((e) =>
      e.getAttribute('aria-label'),
    );
    expect(labels).toEqual(
      expect.arrayContaining(['class Order', 'relation holds from Order to Item']),
    );
    expect(labels.at(-1)).toBe('relation holds from Order to Item');
    expect(hit(element, 'has').querySelector('path')!.getAttribute('d')).toMatch(/^M/);
  });
});

describe('theme', () => {
  it('keeps a color of a class that equals a dark theme color', async () => {
    const { border } = THEMES.dark;
    const source = classes.replace('name: Item }', `name: Item, color: '${border}' }`);
    const element = await loaded({ source });
    const accents = [...element.shadowRoot!.querySelectorAll(`.drawing path[fill="${border}"]`)];
    expect(accents).toHaveLength(1);
    expect(accents[0]!.hasAttribute('data-fill')).toBe(false);
  });

  it('leaves the colors to CSS', async () => {
    const element = await loaded({ source: classes, theme: 'dark' });
    expect(element.theme).toBe('dark');
    expect(find(element, 'svg.drawing [data-fill="card"]')).not.toBeNull();
    const css = find(element, 'style').textContent!;
    expect(css).toContain('var(--cartouche-card, #ffffff)');
    expect(css).toContain('var(--cartouche-card, #202127)');
    expect(css).toContain(":host([theme='dark'])");
    expect(css).toContain('prefers-color-scheme: dark');
    element.theme = null;
    expect(element.theme).toBe('auto');
  });
});

describe('several elements', () => {
  it('share no id, selection or view', async () => {
    const first = await loaded({ source: classes });
    const second = await loaded({ source: classes });
    size(first);
    size(second);
    first.fit();
    second.fit();
    const ids = (element: Element) =>
      [...element.shadowRoot!.querySelectorAll('[id]')].map(({ id }) => id);
    expect(ids(first).length).toBeGreaterThan(0);
    expect(ids(first).filter((id) => ids(second).includes(id))).toEqual([]);

    const before = transform(second);
    first.zoomIn();
    click(hit(first, 'order'));
    expect(transform(second)).toBe(before);
    expect(second.selection).toBeNull();
  });
});

describe('an entity-relationship diagram', () => {
  it('is drawn light and dark, and its entities and relationships can be picked', async () => {
    const element = await loaded({ source: entities });

    expect(hit(element, 'customer').getAttribute('aria-label')).toBe('entity Customer');
    expect(hit(element, 'places').getAttribute('aria-label')).toBe(
      'relationship places from Customer to Order',
    );
    expect(hit(element, 'places').querySelector('path')).not.toBeNull();
    // A theme color is named for the CSS of the theme; one of the file stays as it is.
    expect(find(element, 'svg.drawing [data-fill="card"]')).not.toBeNull();
    expect(find(element, 'svg.drawing [fill="#aa5500"]')?.hasAttribute('data-fill')).not.toBe(true);
  });
});

describe('a state diagram', () => {
  it.each(['light', 'dark'])(
    'is drawn %s, and its states and transitions picked',
    async (theme) => {
      const element = await loaded({ source: states, theme });

      expect(find(element, 'svg.drawing')).not.toBeNull();
      const labels = [...element.shadowRoot!.querySelectorAll('.hit')].map((hit) =>
        hit.getAttribute('aria-label'),
      );
      expect(labels).toEqual(
        expect.arrayContaining([
          'state Unpaid',
          'transition payment received [complete] / book from Unpaid to Paid',
        ]),
      );
      // A transition is picked along its line, not by a rectangle.
      expect(hit(element, 'pay').querySelector('path')).not.toBeNull();
      expect(hit(element, 'unpaid').querySelector('rect')).not.toBeNull();
    },
  );
});

describe('an activity diagram', () => {
  it.each(['light', 'dark'])('is drawn %s, and its nodes and flows picked', async (theme) => {
    const element = await loaded({ source: activities, theme });

    expect(find(element, 'svg.drawing')).not.toBeNull();
    const labels = [...element.shadowRoot!.querySelectorAll('.hit')].map((hit) =>
      hit.getAttribute('aria-label'),
    );
    expect(labels).toEqual(
      expect.arrayContaining([
        'node Check order',
        'flow [data is missing] from Complete? to Check order',
      ]),
    );
    // A flow is picked along its line, not by a rectangle.
    expect(hit(element, 'again').querySelector('path')).not.toBeNull();
    expect(hit(element, 'check').querySelector('rect')).not.toBeNull();
  });
});

describe('a component diagram', () => {
  it.each(['light', 'dark'])(
    'is drawn %s, and its elements and relations picked',
    async (theme) => {
      const element = await loaded({ source: components, theme });

      expect(find(element, 'svg.drawing')).not.toBeNull();
      const labels = [...element.shadowRoot!.querySelectorAll('.hit')].map((hit) =>
        hit.getAttribute('aria-label'),
      );
      expect(labels).toEqual(
        expect.arrayContaining([
          'package Backend',
          'component Orders',
          'interface Payments',
          'requires relation from Orders to Payments',
          'depends-on relation saves orders from Orders to Order store',
        ]),
      );
      // A relation is picked along its line, not by a rectangle.
      expect(hit(element, 'pays').querySelector('path')).not.toBeNull();
      expect(hit(element, 'orders').querySelector('rect')).not.toBeNull();
    },
  );
});

describe('a use case diagram', () => {
  it.each(['light', 'dark'])(
    'is drawn %s, and its elements and relations picked',
    async (theme) => {
      const element = await loaded({ source: useCases, theme });

      expect(find(element, 'svg.drawing')).not.toBeNull();
      const labels = [...element.shadowRoot!.querySelectorAll('.hit')].map((hit) =>
        hit.getAttribute('aria-label'),
      );
      expect(labels).toEqual(
        expect.arrayContaining([
          'actor Customer',
          'system Web shop',
          'use case Place an order',
          'association relation from Customer to Place an order',
          'include relation from Place an order to Pay',
          'extend relation has a coupon from Redeem a coupon to Place an order',
          'generalization relation from Member to Customer',
        ]),
      );
      // A relation is picked along its line, not by a rectangle.
      expect(hit(element, 'payment').querySelector('path')).not.toBeNull();
      expect(hit(element, 'order').querySelector('rect')).not.toBeNull();
    },
  );
});

describe('a C4 diagram', () => {
  it('is drawn light and dark, and its elements and lines can be picked', async () => {
    const element = await loaded({ source: c4, theme: 'light' });
    for (const theme of ['light', 'dark', 'auto'] as const) {
      element.theme = theme;
      // The colors of the theme are left to CSS.
      expect(find(element, 'svg.drawing').querySelector('[data-fill="card"]')).not.toBeNull();
      expect(find(element, 'svg.drawing').querySelector('[data-stroke="muted"]')).not.toBeNull();
    }
    expect(hit(element, 'web').getAttribute('aria-label')).toBe('container Web app');
    expect(hit(element, 'orders').getAttribute('aria-label')).toBe(
      'relation Orders goods from Customer to Web app',
    );
    expect(hit(element, 'web').querySelector('rect')).not.toBeNull();
    expect(hit(element, 'orders').querySelector('path')!.getAttribute('d')).toMatch(/^M/);

    const selected = next<DiagramSelectDetail>(element, 'select');
    click(hit(element, 'orders').firstElementChild!);
    expect((await selected).selection).toMatchObject({ id: 'orders', path: ['relations', 0] });
    expect(hit(element, 'orders').getAttribute('aria-pressed')).toBe('true');
  });
});

describe('a flowchart', () => {
  it('has nodes and lines that can be picked, and names a line by the texts of its ends', async () => {
    const element = await loaded({ source: flowchart });

    expect(hit(element, 'pack').querySelector('rect')).not.toBeNull();
    expect(hit(element, 'available').querySelector('path')!.getAttribute('d')).toMatch(/^M/);
    expect(hit(element, 'available').getAttribute('aria-label')).toBe(
      'line in stock from In stock? to Pack the goods',
    );
  });
});

describe('a data flow diagram', () => {
  it('has elements, boundaries and flows that can be picked', async () => {
    const element = await loaded({ source: dataFlow });

    expect(hit(element, 'customer').getAttribute('aria-label')).toBe('external Customer');
    expect(hit(element, 'web').getAttribute('aria-label')).toBe('process Take the order');
    expect(hit(element, 'cloud').getAttribute('aria-label')).toBe('boundary Cloud');
    expect(hit(element, 'order').querySelector('path')!.getAttribute('d')).toMatch(/^M/);
    expect(hit(element, 'order').getAttribute('aria-label')).toBe(
      'flow cart from Customer to Take the order',
    );
  });
});

describe('a mind map', () => {
  it.each(['light', 'dark'])('is drawn %s, and its nodes picked', async (theme) => {
    const element = await loaded({ source: mindMap, theme });
    const drawing = find(element, 'svg.drawing');
    // The colors of the theme are left to CSS, that of the branch stays.
    expect(drawing.querySelector('[data-fill="card"]')).not.toBeNull();
    expect(drawing.querySelector('[data-fill="text"]')).not.toBeNull();
    expect(drawing.innerHTML).toContain('stroke="#');
    expect(
      [...element.shadowRoot!.querySelectorAll('.hit')].map((e) => e.getAttribute('aria-label')),
    ).toEqual(
      expect.arrayContaining([
        'root Product launch',
        'node Marketing',
        'node Website',
        'node Support',
      ]),
    );
    // A node is picked by its card; the lines are no elements.
    expect(hit(element, 'site').querySelector('rect')).not.toBeNull();
    expect(element.shadowRoot!.querySelector('.hit path')).toBeNull();

    const selected = next<DiagramSelectDetail>(element, 'select');
    click(hit(element, 'site').firstElementChild!);
    expect((await selected).selection).toMatchObject({
      id: 'site',
      path: ['root', 'children', 0, 'children', 0],
    });
  });
});

describe('a mind map with a note and a frame', () => {
  it('has both among what can be picked, by their own names', async () => {
    const source = `${mindMap}annotations:
  - { id: why, type: note, text: Because., to: site }
  - { id: first, type: frame, name: First week, around: [site] }
`;
    const element = await loaded({ source });

    expect(hit(element, 'why').getAttribute('aria-label')).toBe('note Because.');
    expect(hit(element, 'first').getAttribute('aria-label')).toBe('frame First week');
  });
});

describe('a deployment diagram', () => {
  it.each(['light', 'dark'])(
    'is drawn %s, and its nodes, artifacts and relations picked',
    async (theme) => {
      const element = await loaded({ source: deployment, theme });

      expect(find(element, '.viewport').getAttribute('aria-label')).toBe(
        'deployment diagram: Shop',
      );
      expect(find(element, 'svg.drawing').querySelector('[data-fill="card"]')).not.toBeNull();
      const labels = [...element.shadowRoot!.querySelectorAll('.hit')].map((hit) =>
        hit.getAttribute('aria-label'),
      );
      expect(labels).toEqual(
        expect.arrayContaining([
          'node Cluster',
          'artifact orders.jar',
          'node Database server',
          'communication-path relation TCP from Cluster to Database server',
          'depends-on relation from orders.jar to orders.yaml',
        ]),
      );
      // A relation is picked along its line, not by a rectangle.
      expect(hit(element, 'stores').querySelector('path')).not.toBeNull();
      expect(hit(element, 'orders').querySelector('rect')).not.toBeNull();
    },
  );
});
