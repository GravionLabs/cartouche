import { TestBed } from '@angular/core/testing';
import {
  classDiagramEditor,
  DocumentRegistry,
  DraftStore,
  HOST,
} from '@gravionlabs/cartouche-editor';
import { MemoryHost } from '@gravionlabs/cartouche-editor/testing';
import { App } from './app';
import { appConfig } from './app.config';
import { NOTICE_SHOWN } from './notice-toasts';

// jsdom has no ResizeObserver; the frame and f-flow use it.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

describe('notices as toasts', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [...appConfig.providers, { provide: HOST, useValue: new MemoryHost() }],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  /** The app with one document, and from then on with a time that only the test moves. */
  async function show() {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    document.body.append(element);
    const registry = TestBed.inject(DocumentRegistry);
    const document_ = await registry.create(classDiagramEditor);
    await fixture.whenStable();
    vi.useFakeTimers();
    const settle = async (time = 0) => {
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(time);
      TestBed.tick();
    };
    const toasts = () => [...element.querySelectorAll<HTMLElement>('.hx-toast-item')];
    const texts = () =>
      toasts().map((toast) => toast.querySelector('.hx-toast-detail')!.textContent!.trim());
    const close = () => element.querySelector<HTMLButtonElement>('.hx-toast-close')!;
    return {
      element,
      registry,
      store: document_.store,
      id: document_.id,
      settle,
      toasts,
      texts,
      close,
    };
  }

  it('shows a notice as a toast that screen readers announce, not as a pill', async () => {
    const { element, store, settle, toasts, texts, close } = await show();
    store.setNotice('Converted.');
    await settle();

    expect(texts()).toEqual(['Converted.']);
    expect(toasts()[0]!.getAttribute('role')).toBe('status');
    expect(toasts()[0]!.getAttribute('aria-live')).toBe('polite');
    expect(element.querySelector('cx-document-messages .notice')).toBeNull();
    expect(close().getAttribute('aria-label')).toBe('Close');
  });

  it('closes a notice with its button', async () => {
    const { store, settle, texts, close } = await show();
    store.setNotice('Converted.');
    await settle();

    close().click();
    await settle();

    expect(texts()).toEqual([]);
    expect(store.notice()).toBeNull();
  });

  it('keeps a notice for the time to read it, then takes it away', async () => {
    const { store, settle, texts } = await show();
    store.setNotice('Converted.');
    await settle(NOTICE_SHOWN - 1);
    expect(texts()).toEqual(['Converted.']);
    expect(NOTICE_SHOWN).toBeGreaterThanOrEqual(8000);

    await settle(1);
    expect(texts()).toEqual([]);
    expect(store.notice()).toBeNull();
  });

  it('keeps a notice that has the focus, also when the pointer leaves it', async () => {
    const { store, settle, toasts, texts, close } = await show();
    store.setNotice('Converted.');
    await settle();
    close().focus();
    toasts()[0]!.dispatchEvent(new MouseEvent('mouseenter'));
    toasts()[0]!.dispatchEvent(new MouseEvent('mouseleave'));

    await settle(3 * NOTICE_SHOWN);
    expect(texts()).toEqual(['Converted.']);

    close().blur();
    await settle(NOTICE_SHOWN);
    expect(texts()).toEqual([]);
  });

  it('shows the notice of the document shown, and a new one with its whole time', async () => {
    const { registry, store, id, settle, texts } = await show();
    store.setNotice('Converted.');
    await settle(NOTICE_SHOWN - 1);
    store.setNotice('Reduced.');
    await settle(NOTICE_SHOWN - 1);
    expect(texts()).toEqual(['Reduced.']);

    vi.useRealTimers();
    const other = await registry.create(classDiagramEditor);
    vi.useFakeTimers();
    await settle(NOTICE_SHOWN);
    expect(texts()).toEqual([]);
    // Not shown, so not gone.
    expect(store.notice()).toBe('Reduced.');

    registry.activate(id);
    await settle();
    expect(texts()).toEqual(['Reduced.']);
    registry.close(other.id);
  });

  it('leaves an error inline until it is answered', async () => {
    const { element, store, settle, texts } = await show();
    store.setError('Broken.');
    await settle(2 * NOTICE_SHOWN);

    expect(texts()).toEqual([]);
    expect(element.querySelector('cx-document-messages [role=alert]')?.textContent).toContain(
      'Broken.',
    );
  });

  it('says in a toast how many drafts were reopened', async () => {
    const drafts = TestBed.inject(DraftStore);
    const count = vi.spyOn(drafts, 'dismissReopened');
    // The store counts in a private signal; the test sets it as reopening would.
    const reopened = (drafts as unknown as { count: { set(value: number): void } }).count;
    const { settle, texts, close } = await show();

    reopened.set(2);
    await settle();
    expect(texts()).toEqual(['2 unsaved diagrams were reopened']);
    close().click();
    await settle();
    expect(count).toHaveBeenCalled();
    expect(drafts.reopened()).toBe(0);

    reopened.set(1);
    await settle();
    expect(texts()).toEqual(['1 unsaved diagram was reopened']);
    await settle(NOTICE_SHOWN);
    expect(texts()).toEqual([]);
  });
});
