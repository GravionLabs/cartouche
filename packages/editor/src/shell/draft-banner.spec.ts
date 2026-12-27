import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DraftStore } from '../documents/draft-store';
import { DraftBanner } from './draft-banner';

describe('DraftBanner', () => {
  it('shows what could not be done, and nothing about the reopened documents', () => {
    const messages = signal<readonly string[]>([]);
    const drafts = { messages, failed: signal([]), reopened: signal(2) };
    TestBed.configureTestingModule({ providers: [{ provide: DraftStore, useValue: drafts }] });
    const fixture = TestBed.createComponent(DraftBanner);
    const element: HTMLElement = fixture.nativeElement;

    TestBed.tick();
    expect(element.textContent?.trim()).toBe('');

    messages.set(['The draft could not be saved.']);
    TestBed.tick();
    expect(element.querySelector('[role=alert]')?.textContent).toBe(
      'The draft could not be saved.',
    );
  });
});
