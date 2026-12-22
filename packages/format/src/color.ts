// Copied and adapted from Ariadne (https://github.com/GravionLabs/ariadne):
// packages/core/src/diagram.ts at commit 58d8016414153d1d95d87b334252690f5e75b6d6.

/** The accent colors a node can be given; the shell decides how each one looks. */
export const NODE_COLORS = [
  'red',
  'orange',
  'amber',
  'green',
  'teal',
  'blue',
  'purple',
  'pink',
] as const;

/** A palette name or a custom `#rrggbb` color. */
export type NodeColor = (typeof NODE_COLORS)[number] | `#${string}`;

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export const isNodeColor = (value: unknown): value is NodeColor =>
  typeof value === 'string' &&
  ((NODE_COLORS as readonly string[]).includes(value) || HEX_COLOR.test(value));
