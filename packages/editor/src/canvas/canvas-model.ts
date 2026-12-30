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
  /**
   * `true` for a node that is no end of a line to draw or to move: it has no dot and is not marked
   * as a target. Lines that end at it already are drawn as to any other.
   */
  readonly unconnectable?: boolean;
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
  /** Extra class on the group, as on a node. */
  readonly className?: string;
  /** `false` for a group that stays where it is. */
  readonly draggable?: boolean;
  /**
   * Lines can end at the group, as at a node, and on a `connectable` canvas it has a dot to draw one.
   * The height of its head: a line dropped there ends at the group, one dropped on a node inside at
   * the node.
   */
  readonly headHeight?: number;
  /** As that of a node. */
  readonly unconnectable?: boolean;
  /**
   * `true` for a group that is only drawn, behind the nodes and lines: it is not selected, dragged or
   * focused, and a press on it is one on the empty canvas.
   */
  readonly inert?: boolean;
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

/** A point in canvas coordinates. */
export interface CanvasPoint {
  readonly x: number;
  readonly y: number;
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
  /** A line with a `path` drawn in dots, or thicker than the others. */
  readonly stroke?: 'dotted' | 'thick';
  /** A line that only shows how nodes belong together: it is not selected. */
  readonly unselectable?: boolean;
  /** The color of a line with a `path`, as a CSS value; the muted color of text without. */
  readonly color?: string;
  /** The ends of a line with a `path` cannot be dragged elsewhere. */
  readonly fixedEnds?: boolean;
  /** Stands out from the other lines, or steps back behind them. */
  readonly emphasis?: 'current' | 'faded';
  /**
   * For lines between nodes: the line of right angles from the border of the source to that of the
   * target, at least two points. It is drawn as given while the nodes are where it was made for;
   * while one is dragged, a simple line of right angles follows it.
   */
  readonly path?: readonly CanvasPoint[];
  /**
   * The points a line with a `path` is led through by hand, from the source to the target. With them,
   * also with none yet, the line has handles to change them while only it is selected.
   */
  readonly bends?: readonly CanvasPoint[];
  /** The name of the line for screen readers. */
  readonly label?: string;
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
  /**
   * The room the layout gives it. An `insertable` line and one with `bends` need it, so
   * that the "+" and the handles keep off the text.
   */
  readonly size?: { readonly width: number; readonly height: number };
}

/** One text of a line: the line and the `key` of the text. */
export interface CanvasLineText {
  readonly lineId: string;
  readonly key: string;
}

/** A text of a line was double-clicked; the event is that of the double click. */
export interface CanvasLineTextClick extends CanvasLineText {
  readonly event: MouseEvent;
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

/** A line was drawn from a node and let go where nothing is. */
export interface CanvasOpenLine {
  readonly sourceId: string;
  /** Where the pointer let go, of the diagram. */
  readonly at: CanvasPoint;
  /** The same place in the window. */
  readonly point: CanvasPoint;
}

/** The "+" of a line was pressed. */
export interface CanvasLineInsert {
  readonly lineId: string;
  /** Where the button is, in the window. */
  readonly point: CanvasPoint;
}

/** A line and the bends it is to have, all of them. */
export interface CanvasBends {
  readonly id: string;
  readonly bends: readonly CanvasPoint[];
}

/** An end of a connection was dragged to another node. */
export interface CanvasRelink extends CanvasLink {
  readonly id: string;
}

/** Where a node or group was moved to. */
export interface CanvasMove {
  readonly id: string;
  readonly position: { readonly x: number; readonly y: number };
  /** Where the pointer let go, of the diagram; only for a drag with the pointer. */
  readonly at?: CanvasPoint;
}

/** Nodes and groups that a pointer is dragging, and where it is in the diagram. */
export interface CanvasDrag {
  /** Those that were pressed or selected; what lies in them is dragged along. */
  readonly ids: readonly string[];
  readonly at: CanvasPoint;
}
