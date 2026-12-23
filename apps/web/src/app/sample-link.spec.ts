import { TestBed } from '@angular/core/testing';
import {
  classDiagramEditor,
  DocumentFiles,
  DocumentRegistry,
  provideEditorKinds,
} from '@gravionlabs/cartouche-editor';
import { sequenceEditor } from '@gravionlabs/cartouche-editor/kinds/sequence';
import { appImportsSettled } from '../testing/settle-imports';
import { appConfig } from './app.config';
import { takeSampleParam } from './sample-link';

describe('takeSampleParam', () => {
  afterEach(() => history.replaceState(null, '', '/'));

  it('reads the sample and takes only it out of the address', () => {
    history.replaceState({ kept: true }, '', '/app/?a=1&sample=observer#top');
    const length = history.length;

    expect(takeSampleParam(window)).toBe('observer');
    expect(location.pathname + location.search + location.hash).toBe('/app/?a=1#top');
    expect(history.state).toEqual({ kept: true });
    expect(history.length).toBe(length);
  });

  it('gives null and leaves an address without one as it is', () => {
    history.replaceState(null, '', '/?samples=observer');

    expect(takeSampleParam(window)).toBeNull();
    expect(location.search).toBe('?samples=observer');
  });

  it('reads an empty one, which no sample has', () => {
    history.replaceState(null, '', '/?sample=');

    expect(takeSampleParam(window)).toBe('');
    expect(location.search).toBe('');
  });
});

describe('a link to a sample', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => history.replaceState(null, '', '/'));

  function start(search: string): void {
    history.replaceState(null, '', `/${search}`);
    // Without the stylesheet of the canvas that the app's kinds wait for: jsdom loads none.
    TestBed.configureTestingModule({
      providers: [...appConfig.providers, provideEditorKinds(classDiagramEditor, sequenceEditor)],
    });
    TestBed.inject(DocumentRegistry);
  }

  it.each([
    ['observer', 'Observer'],
    ['sign-in', 'Sign in'],
  ])('opens an unsaved copy of %s', async (id, name) => {
    start(`?sample=${id}`);
    const registry = TestBed.inject(DocumentRegistry);

    await appImportsSettled();
    await vi.waitFor(() => expect(registry.active()).not.toBeNull());

    expect(registry.active()!.store.name()).toBe(name);
    expect(registry.active()!.store.dirty()).toBe(true);
    expect(registry.active()!.store.file()).toBeFalsy();
    expect(location.search).toBe('');
    expect(TestBed.inject(DocumentFiles).messages()).toEqual([]);
  });

  it('says that there is no sample of an unknown id', () => {
    start('?sample=nope');

    expect(TestBed.inject(DocumentFiles).messages()).toEqual([
      { text: 'There is no sample "nope".', retry: undefined },
    ]);
    expect(TestBed.inject(DocumentRegistry).documents()).toEqual([]);
    expect(location.search).toBe('');
  });

  it('opens nothing without one', () => {
    start('');

    expect(TestBed.inject(DocumentFiles).messages()).toEqual([]);
    expect(TestBed.inject(DocumentRegistry).documents()).toEqual([]);
  });
});
