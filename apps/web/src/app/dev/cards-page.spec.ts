import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DocumentRegistry } from '@gravionlabs/cartouche-editor';
import { appConfig } from '../app.config';
import { CardsPage } from './cards-page';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

describe('CardsPage', () => {
  it('shows the number of cards asked for, with connections, in the editor', async () => {
    TestBed.configureTestingModule({ providers: appConfig.providers });
    const fixture = TestBed.createComponent(CardsPage);
    fixture.componentRef.setInput('count', '7');
    const element: HTMLElement = fixture.nativeElement;

    await vi.waitFor(async () => {
      // jsdom loads no style sheets, so their arrival is only said.
      document.querySelector('link[href="canvas.css"]')?.dispatchEvent(new Event('load'));
      await TestBed.inject(ApplicationRef).whenStable();
      expect(element.querySelectorAll('.f-node .card')).toHaveLength(7);
    });

    expect(element.querySelectorAll('f-connection')).toHaveLength(6);
    expect(element.querySelector('cx-editor-toolbar')).not.toBeNull();
    expect(element.querySelector('[role=tab]')?.textContent).toContain('Cards');

    const registry = TestBed.inject(DocumentRegistry);
    fixture.destroy();
    expect(registry.documents()).toEqual([]);
  });
});
