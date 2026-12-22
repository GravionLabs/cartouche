// Copied and adapted from Ariadne (https://github.com/GravionLabs/ariadne):
// packages/core/src/diagram.ts and packages/core/src/layout.ts at commit 58d8016414153d1d95d87b334252690f5e75b6d6.

/** Which way the flow of a diagram runs on the canvas. */
export type Direction = 'top-bottom' | 'bottom-top' | 'left-right' | 'right-left';

export const DIRECTIONS: readonly Direction[] = [
  'top-bottom',
  'bottom-top',
  'left-right',
  'right-left',
];

/** The flow runs across the screen rather than down or up it. */
export const isHorizontal = (direction: Direction): boolean =>
  direction === 'left-right' || direction === 'right-left';

/** The flow runs against reading order: up or to the left. */
export const isReversed = (direction: Direction): boolean =>
  direction === 'bottom-top' || direction === 'right-left';

/** How much room the layout leaves between elements and between layers. */
export type Spacing = 'compact' | 'normal' | 'spacious';

export const SPACINGS: readonly Spacing[] = ['compact', 'normal', 'spacious'];

/** The room in pixels between elements side by side (`node`) and between layers (`layer`). */
export const SPACING_GAPS: Readonly<Record<Spacing, { node: number; layer: number }>> = {
  compact: { node: 48, layer: 36 },
  normal: { node: 80, layer: 60 },
  spacious: { node: 128, layer: 96 },
};

/** The edge or middle selected elements are brought to; `center` across, `middle` down. */
export type Alignment = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

/** The way selected elements are spread evenly. */
export type Axis = 'across' | 'down';
