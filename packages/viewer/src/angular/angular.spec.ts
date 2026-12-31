import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component, PLATFORM_ID, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { CartoucheDiagramElement } from '@gravionlabs/cartouche-viewer';
import { classes, sequence } from '../testing';
import {
  CartoucheDiagram,
  type DiagramLoadDetail,
  type DiagramSelectDetail,
  provideCartoucheViewer,
  type ViewerError,
  type ViewerTheme,
} from './index';

@Component({
  imports: [CartoucheDiagram],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<cartouche-diagram
    [src]="src()"
    [source]="source()"
    [theme]="theme()"
    [selection]="selection()"
    (loaded)="loads.push($event)"
    (failed)="errors.push($event)"
    (selected)="selects.push($event)"
  />`,
})
class Host {
  readonly src = signal<string | undefined>(undefined);
  readonly source = signal<string | undefined>(undefined);
  readonly theme = signal<ViewerTheme | undefined>(undefined);
  readonly selection = signal<string | null | undefined>(undefined);
  readonly loads: DiagramLoadDetail[] = [];
  readonly errors: ViewerError[] = [];
  readonly selects: DiagramSelectDetail[] = [];
}

@Component({
  imports: [CartoucheDiagram],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<cartouche-diagram src="static.uml.yaml" />',
})
class StaticHost {}

/** The addresses that `fetch` was asked for: never, with this component. */
const fetched: unknown[] = [];
globalThis.fetch = (input) => {
  fetched.push(input);
  return Promise.reject(new Error('fetch'));
};

const settle = () => new Promise((resolve) => setTimeout(resolve));

async function stable(fixture: ComponentFixture<unknown>): Promise<void> {
  await fixture.whenStable();
  await settle();
  await fixture.whenStable();
}

const elementOf = (fixture: ComponentFixture<unknown>) =>
  (fixture.nativeElement as HTMLElement).querySelector(
    'cartouche-diagram',
  ) as CartoucheDiagramElement;
const drawn = (element: Element, id: string) =>
  element.shadowRoot!.querySelector<SVGElement>(`[data-element-id="${id}"]`);
const status = (element: Element) => element.shadowRoot!.querySelector('.status')!.textContent;

async function create(providers: unknown[] = [], set?: (host: Host) => void) {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), providers as never],
  });
  const fixture = TestBed.createComponent(Host);
  set?.(fixture.componentInstance);
  await stable(fixture);
  return {
    fixture,
    host: fixture.componentInstance,
    element: elementOf(fixture),
    http: TestBed.inject(HttpTestingController),
  };
}

describe('CartoucheDiagram', () => {
  beforeEach(() => (fetched.length = 0));

  it('draws the text it is given and emits loaded, without zone.js', async () => {
    const { host, element } = await create([], (h) => h.source.set(classes));

    expect((globalThis as { Zone?: unknown }).Zone).toBeUndefined();
    expect(drawn(element, 'order')).not.toBeNull();
    expect(host.loads).toEqual([{ kind: 'class-diagram' }]);
  });

  it('loads src with the HttpClient of the app, so that its interceptors apply', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(
          withInterceptors([
            (request, next) =>
              next(request.clone({ setHeaders: { Authorization: 'Bearer token' } })),
          ]),
        ),
        provideHttpClientTesting(),
      ],
    });
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.src.set('shop.uml.yaml');
    await stable(fixture).catch(() => undefined);
    const element = elementOf(fixture);
    await settle();

    const request = TestBed.inject(HttpTestingController).expectOne('shop.uml.yaml');
    expect(request.request.headers.get('Authorization')).toBe('Bearer token');
    request.flush(classes);
    await stable(fixture);

    expect(drawn(element, 'order')).not.toBeNull();
    expect(fixture.componentInstance.loads).toEqual([{ kind: 'class-diagram' }]);
    expect(fetched).toEqual([]);
  });

  it('loads a src written in the template with the HttpClient as well', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(StaticHost);
    fixture.autoDetectChanges();
    await settle();
    await settle();

    TestBed.inject(HttpTestingController).expectOne('static.uml.yaml').flush(classes);
    await stable(fixture);

    expect(drawn(elementOf(fixture), 'order')).not.toBeNull();
    expect(fetched).toEqual([]);
  });

  it.each([
    [404, 'The diagram could not be loaded (HTTP 404).'],
    [0, 'The diagram could not be loaded.'],
  ])('emits failed for a request that ends with %s', async (code, message) => {
    const { fixture, host, element, http } = await create();
    host.src.set('gone.uml.yaml');
    fixture.detectChanges();
    await settle();

    const request = http.expectOne('gone.uml.yaml');
    if (code) request.flush('', { status: code, statusText: 'Not Found' });
    else request.error(new ProgressEvent('error'));
    await stable(fixture);

    expect(host.errors).toEqual([{ reason: 'load', message, status: code || undefined }]);
    expect(status(element)).toBe(message);
  });

  it('cancels the request of a src that is no longer wanted', async () => {
    const { fixture, host, element, http } = await create();
    host.src.set('first.uml.yaml');
    fixture.detectChanges();
    await settle();
    const first = http.expectOne('first.uml.yaml');

    host.src.set('second.uml.yaml');
    fixture.detectChanges();
    await settle();

    expect(first.cancelled).toBe(true);
    http.expectOne('second.uml.yaml').flush(sequence);
    await stable(fixture);
    expect(drawn(element, 'place')).not.toBeNull();
    expect(host.errors).toEqual([]);
  });

  it('lets source win over src', async () => {
    const { element, http } = await create([], (h) => {
      h.src.set('shop.uml.yaml');
      h.source.set(sequence);
    });

    http.expectNone('shop.uml.yaml');
    expect(drawn(element, 'place')).not.toBeNull();
  });

  it('hands theme and selection to the element and emits what the user picks', async () => {
    const { fixture, host, element } = await create([], (h) => {
      h.source.set(classes);
      h.theme.set('dark');
      h.selection.set('order');
    });

    expect(element.getAttribute('theme')).toBe('dark');
    expect(element.selection).toBe('order');
    expect(host.selects).toEqual([]);

    drawn(element, 'item')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await stable(fixture);
    expect(host.selects).toStrictEqual([{ selection: { id: 'item', path: ['classes', 1] } }]);
  });

  it('takes the theme of the settings unless a diagram has its own', async () => {
    const { fixture, host, element } = await create([provideCartoucheViewer({ theme: 'dark' })]);
    expect(element.theme).toBe('dark');

    host.theme.set('light');
    await stable(fixture);
    expect(element.theme).toBe('light');
  });

  it('does not load or draw on a server, and leaves no src in its page', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: PLATFORM_ID, useValue: 'server' },
      ],
    });
    const fixture = TestBed.createComponent(StaticHost);
    await stable(fixture);

    TestBed.inject(HttpTestingController).expectNone('static.uml.yaml');
    expect(elementOf(fixture).hasAttribute('src')).toBe(false);
    expect(TestBed.inject(HttpClient)).toBeDefined();
  });
});
