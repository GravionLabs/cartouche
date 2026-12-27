import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DocumentRegistry } from '../documents/document-registry';
import type { DocumentStore } from '../documents/document-store';
import { provideEditorKinds } from '../documents/editor-kind';
import { addBox, boxEditor, boxKind, type Boxes } from '../documents/testing-kind';
import type { HostAbility } from '../host/host';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { AppErrors } from './app-errors';
import { ErrorBanner } from './error-banner';

/** Cannot write a model with a box `broken`, nor anything once `failing` is set. */
let failing = false;
const kind = {
  ...boxKind,
  serialize: (model: Boxes) => {
    if (failing || model.boxes.includes('broken')) throw new Error('cannot write');
    return boxKind.serialize(model);
  },
};
const editor = { ...boxEditor, load: async () => ({ ...(await boxEditor.load()), kind }) };

describe('ErrorBanner', () => {
  let host: MemoryHost;
  let fixture: ComponentFixture<ErrorBanner>;

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  const setUp = async (abilities?: readonly HostAbility[]) => {
    host = new MemoryHost({ abilities });
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: host }, provideEditorKinds(editor)],
    });
    fixture = TestBed.createComponent(ErrorBanner);
    await settle();
  };
  const create = async () => {
    const document = await TestBed.inject(DocumentRegistry).create(editor);
    return document.store as DocumentStore<Boxes>;
  };
  const fail = async (message = 'Broken.') => {
    TestBed.inject(AppErrors).report(new Error(message));
    await settle();
  };
  const element = () => fixture.nativeElement as HTMLElement;
  const button = (name: string) =>
    element().querySelector<HTMLButtonElement>(`[data-rescue=${name}]`);
  const click = async (name: string) => {
    button(name)!.click();
    await settle();
  };
  const feedback = () => element().querySelector('[role=status]')?.textContent?.trim();

  beforeEach(() => {
    failing = false;
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => vi.restoreAllMocks());

  it('shows nothing without an error', async () => {
    await setUp();

    expect(element().textContent?.trim()).toBe('');
  });

  it('still offers to rescue the diagram behind the settings', async () => {
    await setUp();
    await create();
    TestBed.inject(DocumentRegistry).openSettings();
    await fail();

    expect(button('copy')).not.toBeNull();
  });

  it('says what happened and closes', async () => {
    await setUp();
    await create();
    await fail();

    expect(element().querySelector('[role=alert]')?.textContent).toContain('Something went wrong.');
    expect(element().querySelector('[role=alert]')?.textContent).toContain('Broken.');

    await click('close');

    expect(element().querySelector('[role=alert]')).toBeNull();
  });

  it('offers nothing to copy without a document', async () => {
    await setUp();
    await fail();

    expect(button('copy')).toBeNull();
    expect(button('download')).toBeNull();
    expect(button('close')).not.toBeNull();
  });

  it('copies the text of the diagram', async () => {
    await setUp();
    (await create()).apply(addBox('c'));
    await fail();

    await click('copy');

    expect(host.clipboard?.text).toBe('Untitled\na\nb\nc');
    expect(feedback()).toBe('The diagram is on the clipboard.');
  });

  it('downloads a copy and leaves the document unsaved', async () => {
    await setUp();
    const store = await create();
    store.apply(addBox('c'));
    await fail();
    host.saveNextAs('copy.boxes');

    await click('download');

    expect(host.readFile('copy.boxes')).toBe('Untitled\na\nb\nc');
    expect(feedback()).toBe('A copy was saved as copy.boxes.');
    expect(store.dirty()).toBe(true);
    expect(store.file()).toBeNull();
  });

  it('takes the text of the last model that can be written', async () => {
    await setUp();
    const store = await create();
    store.apply(addBox('c'));
    store.apply(addBox('broken'));
    await fail();

    await click('copy');

    expect(host.clipboard?.text).toBe('Untitled\na\nb\nc');
  });

  it('takes the last text when nothing can be written any more', async () => {
    await setUp();
    (await create()).apply(addBox('c'));
    failing = true;
    await fail();

    await click('copy');

    expect(host.clipboard?.text).toBe('Untitled\na\nb\nc');
  });

  it('says so when there never was a text', async () => {
    failing = true;
    await setUp();
    await create();
    await fail();

    await click('copy');

    expect(feedback()).toContain('The diagram could not be copied');
  });

  it('says why copying failed, and forgets it with the next error', async () => {
    await setUp();
    await create();
    await fail();
    vi.spyOn(host, 'copy').mockRejectedValue(new Error('denied'));

    await click('copy');

    expect(feedback()).toBe('The diagram could not be copied: denied');

    await fail('Again.');

    expect(feedback()).toBe('');
  });

  it('offers no download where the host has no files', async () => {
    await setUp([]);
    await create();
    await fail();

    expect(button('copy')).not.toBeNull();
    expect(button('download')).toBeNull();
  });
});
