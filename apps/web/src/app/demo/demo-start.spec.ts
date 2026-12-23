import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  classDiagramEditor,
  DocumentFiles,
  DocumentRegistry,
  DraftStore,
  HOST,
  provideEditorKinds,
} from '@gravionlabs/cartouche-editor';
import { sequenceEditor } from '@gravionlabs/cartouche-editor/kinds/sequence';
import { appImportsSettled } from '../../testing/settle-imports';
import { appConfig } from '../app.config';
import { demoProviders as demo } from './demo-providers.demo';

/** A draft in the storage of the browser, as an earlier session leaves it. */
function leaveDraft(stored: string): void {
  localStorage.setItem('cartouche-draft:d1', stored);
}

const draftOf = (content: string) =>
  JSON.stringify({ name: 'Mine', content, savedAt: '2026-12-01T10:00:00.000Z' });

/** A draft that can be opened again. */
async function goodDraft(): Promise<string> {
  const { kind } = await classDiagramEditor.load();
  return draftOf(kind.serialize(kind.create('Mine')));
}

describe('the start of the demo', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    history.replaceState(null, '', '/');
    Reflect.deleteProperty(navigator, 'locks');
    vi.restoreAllMocks();
  });

  function start(
    search = '',
    providers = demo,
  ): { registry: DocumentRegistry; write: ReturnType<typeof vi.fn> } {
    history.replaceState(null, '', `/${search}`);
    // Without the stylesheet of the canvas that the app's kinds wait for: jsdom loads none.
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        provideEditorKinds(classDiagramEditor, sequenceEditor),
        ...providers,
      ],
    });
    const registry = TestBed.inject(DocumentRegistry);
    const write = vi.spyOn(TestBed.inject(HOST).drafts!, 'write').mockResolvedValue();
    return { registry, write };
  }

  const names = (registry: DocumentRegistry) =>
    registry.documents().map((document) => document.store.name());

  /** Long enough for the samples to be opened, if they were to be. */
  const settled = () => new Promise((resolve) => setTimeout(resolve, 100));

  async function expectSamples(registry: DocumentRegistry): Promise<void> {
    await appImportsSettled();
    await vi.waitFor(() => expect(names(registry)).toEqual(['Observer', 'Sign in']));
    expect(registry.active()!.store.name()).toBe('Observer');
  }

  it('opens a class and a sequence diagram, the class diagram in front', async () => {
    const { registry } = start();

    await expectSamples(registry);
    expect(registry.documents().map((document) => document.store.kind.id)).toEqual([
      'class-diagram',
      'sequence-diagram',
    ]);
    expect(TestBed.inject(DocumentFiles).messages()).toEqual([]);
  });

  it('counts them as unchanged and writes a draft only after a change', async () => {
    const { registry, write } = start();
    const drafts = TestBed.inject(DraftStore);
    await expectSamples(registry);
    await TestBed.inject(ApplicationRef).whenStable();
    drafts.flush();

    expect(registry.anyDirty()).toBe(false);
    expect(write).not.toHaveBeenCalled();

    const { store } = registry.active()!;
    store.apply((model) => ({ ...(model as object) }));
    TestBed.tick();
    drafts.flush();

    await vi.waitFor(() => expect(write).toHaveBeenCalledOnce());
  });

  it('opens none when there is a draft to restore', async () => {
    leaveDraft(await goodDraft());
    const { registry } = start();

    await appImportsSettled();
    await vi.waitFor(() => expect(names(registry)).toEqual(['Mine']));
    await settled();

    expect(names(registry)).toEqual(['Mine']);
  });

  it('opens them when another window has the only draft', async () => {
    leaveDraft(await goodDraft());
    // As the browser answers for a lock that another window holds.
    type Request = (name: string, options: unknown, use: (lock: null) => unknown) => unknown;
    const request = vi.fn<Request>(async (_name, _options, use) => use(null));
    Object.defineProperty(navigator, 'locks', { value: { request }, configurable: true });
    const { registry } = start();

    await expectSamples(registry);
    expect(request.mock.calls[0]![0]).toBe('cartouche-draft:d1');
    expect(TestBed.inject(DraftStore).reopened()).toBe(0);
  });

  it.each([
    ['is damaged', 'broken'],
    ['holds no diagram', draftOf('')],
  ])('opens them when the only draft %s', async (_what, stored) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    leaveDraft(stored);
    const { registry } = start();

    await expectSamples(registry);
    expect(registry.anyDirty()).toBe(false);
  });

  it('opens only the sample the address names', async () => {
    const { registry } = start('?sample=strategy');

    await appImportsSettled();
    await vi.waitFor(() => expect(registry.active()).not.toBeNull());
    await settled();

    expect(names(registry)).toEqual(['Strategy']);
  });

  it('says that there is no sample of an unknown id and opens the two', async () => {
    const { registry } = start('?sample=nope');

    await expectSamples(registry);
    expect(TestBed.inject(DocumentFiles).messages()).toEqual([
      { text: 'There is no sample "nope".', retry: undefined },
    ]);
  });

  it('is not part of the normal app', async () => {
    const { registry } = start('', []);

    await settled();

    expect(registry.documents()).toEqual([]);
  });
});
