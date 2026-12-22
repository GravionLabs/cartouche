import { TestBed } from '@angular/core/testing';
import { CardsPage } from './cards-page';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

describe('CardsPage', () => {
  it('draws the number of cards asked for, with connections', async () => {
    const fixture = TestBed.createComponent(CardsPage);
    fixture.componentRef.setInput('count', '7');
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;

    expect(element.querySelectorAll('.f-node .card')).toHaveLength(7);
    expect(element.querySelectorAll('f-connection')).toHaveLength(6);
  });
});
