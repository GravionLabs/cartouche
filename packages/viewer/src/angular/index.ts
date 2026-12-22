// `@gravionlabs/cartouche/viewer/angular`: `<cartouche-diagram>` for Angular apps (ADR 0005). Modeled on
// packages/viewer/angular/ of Ariadne (https://github.com/GravionLabs/ariadne) at commit 58d8016.
//
// One file, because the build compiles it with `ngc` as it is. It reaches the element by the name of
// its package, which the published package replaces by `@gravionlabs/cartouche/viewer`.

import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  type EnvironmentProviders,
  inject,
  InjectionToken,
  input,
  makeEnvironmentProviders,
  output,
  PLATFORM_ID,
} from '@angular/core';
import {
  CartoucheDiagramElement,
  defineCartoucheDiagram,
  type DiagramLoadDetail,
  type DiagramSelectDetail,
  type ViewerError,
  type ViewerTheme,
} from '@gravionlabs/cartouche-viewer';

export type { DiagramLoadDetail, DiagramSelectDetail, ViewerError, ViewerTheme };

/** What holds for every `<cartouche-diagram>` of an app. */
export interface CartoucheViewerSettings {
  /** The theme of a diagram that has no `theme` of its own. */
  readonly theme?: ViewerTheme;
}

const SETTINGS = new InjectionToken<CartoucheViewerSettings>('cartouche viewer settings');

/** Sets what holds for every diagram. The component works without it. */
export function provideCartoucheViewer(
  settings: CartoucheViewerSettings = {},
): EnvironmentProviders {
  return makeEnvironmentProviders([{ provide: SETTINGS, useValue: settings }]);
}

/**
 * Shows one diagram read-only. The host of the component is the custom element itself, so its CSS
 * properties and parts are set on `cartouche-diagram`.
 *
 * `src` is loaded with the `HttpClient` of the app, so that its interceptors and sign-in apply;
 * `source` is the text of a diagram and wins over `src`. On a server nothing is loaded or drawn.
 */
@Component({
  selector: 'cartouche-diagram',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CartoucheDiagram {
  /** The address of a diagram file. */
  readonly src = input<string | null>();
  /** The text of a diagram. */
  readonly source = input<string | null>();
  readonly theme = input<ViewerTheme | null>();
  /** The id of the picked element. Setting it does not emit `selected`. */
  readonly selection = input<string | null>();

  /** The diagram was read and drawn: the `load` event of the element. */
  readonly loaded = output<DiagramLoadDetail>();
  /** Nothing is shown: the `error` event of the element. */
  readonly failed = output<ViewerError>();
  /** The user picked an element or cleared the selection: the `select` event of the element. */
  readonly selected = output<DiagramSelectDetail>();

  constructor() {
    const element = inject<ElementRef<CartoucheDiagramElement>>(ElementRef).nativeElement;
    if (!isPlatformBrowser(inject(PLATFORM_ID))) {
      // An `src` written in a template is an attribute as well. Left in the page of the server, the
      // browser's element could fetch it by itself, past the `HttpClient`.
      element.removeAttribute('src');
      return;
    }
    const http = inject(HttpClient);
    const settings = inject(SETTINGS, { optional: true });

    defineCartoucheDiagram();
    // Also when it is not in the document yet: what follows needs the element's own accessors.
    customElements.upgrade(element);
    // Before the element loads, which it does in a microtask.
    element.fetcher = (url, signal) =>
      new Promise((resolve, reject) => {
        const request = http
          .get(url, { responseType: 'text' })
          .subscribe({ next: resolve, error: reject });
        signal.addEventListener('abort', () => request.unsubscribe(), { once: true });
      });

    const forward = <T>(type: string, to: { emit(detail: T): void }) =>
      element.addEventListener(type, (event) => to.emit((event as CustomEvent<T>).detail));
    forward('load', this.loaded);
    forward('error', this.failed);
    forward('select', this.selected);

    // In this order: a new file clears the selection, so a selection given with it comes after.
    effect(() => (element.src = this.src() ?? null));
    effect(() => (element.source = this.source() ?? null));
    effect(() => (element.theme = this.theme() ?? settings?.theme ?? null));
    effect(() => {
      const selection = this.selection();
      if (selection !== undefined) element.selection = selection;
    });
  }
}
