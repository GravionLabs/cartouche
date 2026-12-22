/** A box on the canvas. What is drawn in it is the template of the one who uses the canvas. */
export interface CanvasNode {
  readonly id: string;
  /** The top left corner in canvas coordinates. */
  readonly position: { readonly x: number; readonly y: number };
}

/** A line between the borders of two nodes. */
export interface CanvasConnection {
  readonly id: string;
  readonly sourceId: string;
  readonly targetId: string;
}
