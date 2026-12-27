/**
 * A readable diagram cannot be written as asked: the renderer of pictures failed, or its kind has no
 * such export. Apart from `png.ts`, so that naming it does not load the renderer.
 */
export class RenderError extends Error {}
