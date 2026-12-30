// What f-flow does with the keys, and whether it is moving something with them.
import { HostAttributeToken, inject, Injectable, type Provider } from '@angular/core';
import {
  F_A11Y_CONFIG,
  F_DEFAULT_A11Y_MESSAGES as MESSAGES,
  mergeA11yConfig,
  provideFFlow,
  withA11y,
} from '@foblex/flow';

/**
 * Arrows, Space to move, Delete and select all. The zoom keys of f-flow stay off: the toolbar
 * listens for those of the list of shortcuts, and both would zoom twice.
 */
const A11Y = { coarseMoveStep: 50, keys: { zoomIn: [], zoomOut: [], zoomReset: [] } };

/**
 * Whether elements are picked up with Space, so that the arrows move them. f-flow tells it only by
 * what it says to screen readers, so this listens there; the texts are those of f-flow.
 */
@Injectable()
export class KeyboardGrab {
  private held = false;

  get active(): boolean {
    return this.held;
  }

  readonly messages = {
    grabbed: (label: string) => {
      this.held = true;
      return MESSAGES.grabbed(label);
    },
    dropped: (label: string, x: number, y: number) => {
      this.held = false;
      return MESSAGES.dropped(label, x, y);
    },
    moveCancelled: (label: string) => {
      this.held = false;
      return MESSAGES.moveCancelled(label);
    },
  };
}

/** The keyboard layer of a canvas, for the providers of its component. */
export const CANVAS_A11Y: readonly Provider[] = [
  // The keyboard layer is off in f-flow unless asked for.
  provideFFlow(withA11y(A11Y)),
  KeyboardGrab,
  {
    // Drawing a line with the keyboard only where the canvas is `connectable`, and picking a
    // node up only where it is not `fixedByKeys`.
    provide: F_A11Y_CONFIG,
    useFactory: () => {
      const attribute = (name: string) =>
        inject(new HostAttributeToken(name), { optional: true }) !== null;
      return mergeA11yConfig({
        ...A11Y,
        messages: inject(KeyboardGrab).messages,
        keys: {
          ...A11Y.keys,
          ...(attribute('connectable') ? {} : { connect: [] }),
          ...(attribute('fixedByKeys') ? { grab: [] } : {}),
        },
      });
    },
  },
];
