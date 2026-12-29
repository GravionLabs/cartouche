// The command "Print…": where it is offered, its key and what it hands to the host.

import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { SvgOptions } from '@gravionlabs/cartouche-format';
import { DocumentRegistry } from '../documents/document-registry';
import { provideEditorKinds } from '../documents/editor-kind';
import { boxEditor, boxKind, type Boxes } from '../documents/testing-kind';
import { HOST_ABILITIES, type HostAbility } from '../host/host';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { SAME_PRESS } from '../shortcuts/key-runs';
import { provideMemoryStorage } from '../testing/memory-storage';
import { DocumentFiles } from './document-files';
import { MenuCommands } from './menu-commands';
import { TestingProgram } from './testing-program';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const kind = {
  ...boxKind,
  svg: (model: Boxes, options?: SvgOptions) =>
    `<svg width="10" height="4" data-options='${JSON.stringify(options)}'>${model.boxes.join()}</svg>`,
};
const editor = { ...boxEditor, load: async () => ({ ...(await boxEditor.load()), kind }) };

describe('printing the diagram', () => {
  let host: MemoryHost;
  let element: HTMLElement;

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  const setUp = async (abilities?: readonly HostAbility[]) => {
    host = new MemoryHost({ abilities });
    TestBed.configureTestingModule({
      providers: [
        provideMemoryStorage(),
        { provide: HOST, useValue: host },
        provideEditorKinds(editor),
      ],
    });
    element = TestBed.createComponent(TestingProgram).nativeElement;
    document.body.append(element);
    await settle();
  };
  const open = async () => {
    await TestBed.inject(DocumentRegistry).open(editor, {
      model: { title: 't', boxes: ['a', 'b'] },
      name: 't',
    });
    await settle();
    await vi.waitFor(() => expect(element.querySelector('[data-action=export]')).not.toBeNull());
    await settle();
  };
  const command = () =>
    TestBed.inject(MenuCommands)
      .commands()
      .find(({ id }) => id === 'print');
  const press = async () => {
    const init = { key: 'p', ctrlKey: true, bubbles: true, cancelable: true };
    const event = new KeyboardEvent('keydown', init);
    document.body.dispatchEvent(event);
    await settle();
    return event.defaultPrevented;
  };
  const printedSvgs = () => host.printed.map(({ svg }) => svg);
  const drawing =
    `<svg width="10" height="4" data-options='` +
    `{"theme":"light","background":"none","idPrefix":"print-"}'>a,b</svg>`;

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    document.body.replaceChildren();
  });

  it('is not offered without a diagram, and the key stays that of the browser', async () => {
    await setUp();

    expect(command()).toBeUndefined();
    expect(await press()).toBe(false);
    expect(host.printed).toEqual([]);
  });

  it('prints the light drawing without background by command and by Ctrl+P', async () => {
    await setUp();
    await open();

    expect(command()).toMatchObject({ label: 'Print…', group: 'File', shortcut: 'Mod+P' });
    command()!.run();
    await settle();
    // Later than the menu and the page hear of one press of a key.
    await new Promise((resolve) => setTimeout(resolve, SAME_PRESS));
    expect(await press()).toBe(true);

    expect(printedSvgs()).toEqual([drawing, drawing]);
    expect(host.printed[0]!.css).toContain('size: landscape;');
  });

  it('is in the export menu, which closes', async () => {
    await setUp();
    await open();
    element.querySelector<HTMLElement>('[data-action=export]')!.click();
    await settle();

    element.querySelector<HTMLElement>('[data-action=print]')!.click();
    await settle();

    expect(printedSvgs()).toEqual([drawing]);
    expect(element.querySelector('[data-action=print]')).toBeNull();
  });

  it('is nowhere with a host that cannot print', async () => {
    await setUp(HOST_ABILITIES.filter((a) => a !== 'print' && a !== 'document-session'));
    await open();
    element.querySelector<HTMLElement>('[data-action=export]')!.click();
    await settle();

    expect(command()).toBeUndefined();
    expect(element.querySelector('[data-action=print]')).toBeNull();
    expect(await press()).toBe(false);
  });

  it('says why a diagram could not be printed', async () => {
    await setUp();
    await open();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(host, 'print').mockRejectedValue(new Error('No printer.'));

    command()!.run();
    await settle();

    expect(TestBed.inject(DocumentFiles).messages()).toEqual([
      expect.objectContaining({ text: 'The diagram could not be printed: No printer.' }),
    ]);
  });
});
