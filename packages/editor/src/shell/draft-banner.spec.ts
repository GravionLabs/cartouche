import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DraftStore } from '../documents/draft-store';
import { DraftBanner, REOPENED_SHOWN } from './draft-banner';

describe('DraftBanner', () => {
  afterEach(() => vi.useRealTimers());

  function show() {
    vi.useFakeTimers();
    const reopened = signal(0);
    const drafts = {
      messages: signal([]),
      failed: signal([]),
      reopened,
      dismissReopened: () => reopened.set(0),
    };
    TestBed.configureTestingModule({ providers: [{ provide: DraftStore, useValue: drafts }] });
    const fixture = TestBed.createComponent(DraftBanner);
    const element: HTMLElement = fixture.nativeElement;
    const settle = async (time = 0) => {
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(time);
      TestBed.tick();
    };
    const status = () => element.querySelector('[role=status]')!.textContent?.trim();
    return { element, reopened, settle, status };
  }

  it('announces how many documents were reopened, and goes away by itself', async () => {
    const { reopened, settle, status } = show();
    await settle();
    // There, and empty, before there is something to announce.
    expect(status()).toBe('');

    reopened.set(2);
    await settle(REOPENED_SHOWN - 1);
    expect(status()).toContain('2 unsaved diagrams were reopened');

    await settle(1);
    expect(status()).toBe('');
  });

  it('can be closed', async () => {
    const { element, reopened, settle, status } = show();
    reopened.set(1);
    await settle();
    expect(status()).toContain('1 unsaved diagram was reopened');

    element.querySelector<HTMLButtonElement>('[aria-label="Close message"]')!.click();
    await settle();

    expect(status()).toBe('');
  });
});
