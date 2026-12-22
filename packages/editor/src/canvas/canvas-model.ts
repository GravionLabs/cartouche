/** A box on the canvas. What is drawn in it is the template of the one who uses the canvas. */
export interface CanvasNode {
  readonly id: string;
  /** The top left corner in canvas coordinates. */
  readonly position: { readonly x: number; readonly y: number };
  /** The id of the group the node is in; it moves with the group and can be dragged out of it. */
  readonly parentId?: string;
  /** The name for screen readers; without it the text of the node is read. */
  readonly label?: string;
  /** Extra class on the node, for styles of whoever uses the canvas. */
  readonly className?: string;
  /** `false` for a node that stays where it is. */
  readonly draggable?: boolean;
  /**
   * Points of the node where connections end. With them the node itself is no end of a connection:
   * connections name the ids of the ports. Such a node is in no group.
   */
  readonly ports?: readonly CanvasPort[];
}

/** A box behind its nodes. What is drawn in it is the group template of the one who uses the canvas. */
export interface CanvasGroup {
  readonly id: string;
  readonly position: { readonly x: number; readonly y: number };
  readonly size: { readonly width: number; readonly height: number };
  /** The name of the group for screen readers. */
  readonly label?: string;
  /** The id of the group around this one; it stays in front of that, also when that is selected. */
  readonly parentId?: string;
  /** `false` for a group that stays where it is. */
  readonly draggable?: boolean;
}

export type CanvasSide = 'left' | 'right';

/** A point where a connection ends, relative to the top left corner of its node. */
export interface CanvasPort {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  /** Where the line leaves the point. */
  readonly side: CanvasSide;
}

/** A line between two nodes, from border to border, or between two ports. */
export interface CanvasConnection {
  readonly id: string;
  /** The id of a node or of a port. */
  readonly sourceId: string;
  readonly targetId: string;
  /** Lines between ports: straight, or at right angles for a loop. */
  readonly route?: 'straight' | 'segment';
  /** How far a `segment` line reaches out of its ports. */
  readonly offset?: number;
  readonly sides?: { readonly source: CanvasSide; readonly target: CanvasSide };
  /** An arrow head at the target. */
  readonly arrow?: 'open' | 'filled';
  readonly dashed?: boolean;
}

/** Where a node or group was moved to. */
export interface CanvasMove {
  readonly id: string;
  readonly position: { readonly x: number; readonly y: number };
}
