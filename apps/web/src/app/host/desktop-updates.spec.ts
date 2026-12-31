import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { classDiagramEditor, DocumentRegistry } from '@gravionlabs/cartouche-editor';
import { type HxUpdateBackend, HxUpdateService } from '@gravionlabs/helix-app';
import { App } from '../app';
import { appConfig } from '../app.config';
import { installRefusal, provideDesktopUpdates } from './desktop-updates';
import { DESKTOP_UPDATES } from './updates-offered';

function fakeUpdater() {
  return {
    check: vi.fn<HxUpdateBackend['check']>(async () => ({
      version: '9.0.0',
      notes: null,
      date: null,
    })),
    install: vi.fn<HxUpdateBackend['install']>(async () => {}),
    relaunch: vi.fn<HxUpdateBackend['relaunch']>(async () => {}),
  };
}

async function started(updater = fakeUpdater(), offered = true) {
  TestBed.configureTestingModule({
    providers: [...appConfig.providers, provideDesktopUpdates(async () => offered, updater)],
  });
  const service = TestBed.inject(HxUpdateService);
  const settle = () => TestBed.inject(ApplicationRef).whenStable();
  await new Promise((resolve) => setTimeout(resolve));
  await settle();
  return { updater, service, settle };
}

/** A document with changes that are not saved. */
async function edit() {
  const registry = TestBed.inject(DocumentRegistry);
  const document = await registry.create(classDiagramEditor);
  document.store.apply((model) => ({ ...(model as object) }));
  return { registry, document };
}

describe('the updates of the desktop app', () => {
  beforeAll(() => classDiagramEditor.load(), 60_000);
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('looks at the start and on request, and installs nothing by itself', async () => {
    const { updater, service } = await started();
    expect(updater.check).toHaveBeenCalledTimes(1);
    expect(service.state()).toEqual({
      status: 'available',
      update: { version: '9.0.0', notes: null, date: null },
    });

    await service.check({ manual: true });

    expect(updater.check).toHaveBeenCalledTimes(2);
    expect(updater.install).not.toHaveBeenCalled();
  });

  it('looks for nothing where no update is offered', async () => {
    const { updater, service } = await started(fakeUpdater(), false);

    expect(updater.check).not.toHaveBeenCalled();
    expect(service.state()).toEqual({ status: 'idle' });
    expect(TestBed.inject(DESKTOP_UPDATES)()).toBe(false);
  });

  it('says nothing when the look at the start fails, but does for one on request', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const updater = fakeUpdater();
    updater.check.mockRejectedValue(new Error('no network'));
    const { service } = await started(updater);
    expect(service.state()).toEqual({ status: 'current' });
    expect(service.currentShown()).toBe(false);

    await service.check({ manual: true });

    expect(service.state()).toEqual({ status: 'error', step: 'check', message: 'no network' });
  });

  it('does not install with unsaved documents, and does once there are none', async () => {
    const { updater, service } = await started();
    const { registry, document } = await edit();

    await service.installAndRestart();

    expect(updater.install).not.toHaveBeenCalled();
    expect(service.state()).toMatchObject({
      status: 'error',
      step: 'install',
      message: 'Save or close the unsaved documents first, then try again.',
    });

    registry.close(document.id);
    await service.installAndRestart();

    expect(updater.install).toHaveBeenCalledTimes(1);
    expect(updater.relaunch).toHaveBeenCalledTimes(1);
  });

  it('takes no input while it installs, and again after a download that failed', async () => {
    const updater = fakeUpdater();
    let fail: (error: Error) => void = () => {};
    updater.install.mockReturnValue(new Promise((_, reject) => (fail = reject)));
    const { service, settle } = await started(updater);
    const pressed = vi.fn<(event: Event) => void>();
    window.addEventListener('keydown', pressed);

    const installed = service.installAndRestart();
    await new Promise((resolve) => setTimeout(resolve));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z' }));

    expect(document.body.inert).toBe(true);
    expect(pressed).not.toHaveBeenCalled();

    fail(new Error('the download broke off'));
    await installed;
    await settle();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z' }));

    expect(document.body.inert).toBe(false);
    expect(pressed).toHaveBeenCalledTimes(1);
    window.removeEventListener('keydown', pressed);
  });

  it.each([
    [true, false, false],
    [false, false, false],
    [true, true, false],
    [false, true, true],
  ])('with unsaved %s and consent %s may install: %s', (unsaved, consented, may) => {
    expect(installRefusal(unsaved, consented) === null).toBe(may);
  });

  it.each([true, false])('shows it beside the version only where offered: %s', async (offered) => {
    const { settle } = await started(fakeUpdater(), offered);
    const app = TestBed.createComponent(App);
    await settle();

    const item = (app.nativeElement as HTMLElement).querySelector('hx-status-bar hx-status-update');

    expect(!!item).toBe(offered);
  });
});
