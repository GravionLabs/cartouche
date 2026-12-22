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

/** A point in canvas coordinates. */
export interface CanvasPoint {
  readonly x: number;
  readonly y: number;
}

/** A line between two nodes. */
export interface CanvasConnection {
  readonly id: string;
  readonly sourceId: string;
  readonly targetId: string;
  /**
   * The line of right angles from the border of the source to that of the target, at least two
   * points. It is drawn as given while the nodes are where it was made for; while one is dragged,
   * a simple line of right angles follows it. Without it a straight line joins the borders.
   */
  readonly route?: readonly CanvasPoint[];
  /** The name of the line for screen readers. */
  readonly label?: string;
  readonly dashed?: boolean;
  /** Names of `markers` of the canvas, at the source and at the target. */
  readonly startMarker?: string;
  readonly endMarker?: string;
  /** Texts on small surfaces, each with the place its middle belongs to. */
  readonly texts?: readonly CanvasText[];
}

export interface CanvasText {
  readonly key: string;
  readonly text: string;
  readonly position: CanvasPoint;
}

/** The end of a line, drawn along it; `refX` and `refY` are the point that lies on its end. */
export interface CanvasMarker {
  readonly width: number;
  readonly height: number;
  readonly refX: number;
  readonly refY: number;
  readonly path: string;
  /** `line`: filled in the color of the line; `hollow`: in that of a card; `none`: open. */
  readonly fill: 'line' | 'hollow' | 'none';
}

/** A line was drawn from one node to another. */
export interface CanvasLink {
  readonly sourceId: string;
  readonly targetId: string;
}

/** An end of a connection was dragged to another node. */
export interface CanvasRelink extends CanvasLink {
  readonly id: string;
}
