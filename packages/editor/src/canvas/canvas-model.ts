/** A box on the canvas. What is drawn in it is the template of the one who uses the canvas. */
export interface CanvasNode {
  readonly id: string;
  /** The top left corner in canvas coordinates. */
  readonly position: { readonly x: number; readonly y: number };
  /** The id of the group the node is in; it moves with the group and can be dragged out of it. */
  readonly parentId?: string;
  /** The name of the node for screen readers. */
  readonly label?: string;
}

/** A box behind its nodes. What is drawn in it is the group template of the one who uses the canvas. */
export interface CanvasGroup {
  readonly id: string;
  readonly position: { readonly x: number; readonly y: number };
  readonly size: { readonly width: number; readonly height: number };
  /** The name of the group for screen readers. */
  readonly label?: string;
}

/** Where a node or group was moved to. */
export interface CanvasMove {
  readonly id: string;
  readonly position: { readonly x: number; readonly y: number };
}

/** A line between the borders of two nodes. */
export interface CanvasConnection {
  readonly id: string;
  readonly sourceId: string;
  readonly targetId: string;
}
