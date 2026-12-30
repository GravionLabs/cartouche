// What every drawn diagram needs, whatever its kind, and what the comparisons of two states share. The escaping and the blocks of Markdown and of Mermaid
// have entries of their own, `/markdown` and `/mermaid`: each has an `escape`. So has PlantUML text,
// `/plantuml`. So has the shared reader
// of Mermaid text, `/mermaid-source`.

export { alternativeText, count, listed, sentence } from './alternative';
export {
  type AnnotatedDrawing,
  annotateLinked,
  layoutAnnotations,
  type LinkedDrawing,
} from './annotations/layout';
export { type NameOf, namesOf } from './annotations/remark';
export { annotationSentence, drawAnnotations } from './annotations/svg';
export {
  type Coverable,
  diffAnnotations,
  mergeAnnotations,
  withoutCovering,
} from './annotations/compare';
export { textSize, wrapText } from './text';
export {
  changed,
  content,
  fieldChanges,
  merge,
  pair,
  reordered,
  type Fields,
  type Pairs,
} from './diff';
export {
  BADGE,
  badge,
  changeSummary,
  FADED,
  legend,
  MARK_COLORS,
  MARKS,
  middle,
  outline,
  REMOVED_DASH,
  type Comparison,
  type Drawn,
  type Mark,
  type Paint,
} from './comparison';
export { type Grown, roomFor } from './room';
export { MARGIN, svgDocument, type SvgHead } from './svg/document';
export { markerAttribute, markerDefs, OPEN_ARROW, type Marker } from './svg/markers';
export {
  distance,
  escapeXml,
  num,
  rectElement,
  rectPath,
  roundedPath,
  textElement,
  textLines,
  toward,
  type TextStyle,
} from './svg/markup';
export { FONT, THEMES, type SvgTheme } from './svg/theme';
export { accentColor } from './svg/accent';
export { cut, viewOf } from './svg/frame';
export { SHAPE_LEGEND, shapeLegend, shapeLegendBox } from './svg/shape-legend';
export {
  ACTOR_FIGURE,
  bar,
  cylinder,
  diamond,
  dot,
  lineLabel,
  type Side,
  socket,
} from './svg/shapes';
export { cornerDepth, leaving, ontoSide, type Outline } from './route/outline';
export { barAnchors, barSize, busiestSide, type BarAnchor, type BarEnd } from './route/bar';
export {
  freeOf,
  LABEL_REACH,
  labelPlace,
  placeAt,
  placesAround,
  segmentIndex,
  type Place,
} from './route/labels';
export { crossedBy, orthogonal, type Ends } from './route/orthogonal';
export { orthogonalThrough } from './route/through';
export { overlaps, RectIndex } from './route/rect-index';
export { byPair, LOOP, PARALLEL_GAP, pairOf, straightRoutes, type Link } from './route/straight';
export { moveApart, type MovableLine } from './nested/apart';
export { layoutNested, nestedRoutes, type NestedDiagram, type NestedLayout } from './nested/layout';
export {
  drawNestedLines,
  linkLabels,
  obstacleIndex,
  type LinkLabel,
  type NestedLines,
  type Placed,
  type RoutedLink,
} from './nested/lines';
export { cardIndex, drawDetouredLines } from './nested/detoured';
export { diffNested, type NestedElement, type NestedLink, type NestedParts } from './nested/diff';
export { type NestedDrawing, together } from './nested/compare';
export { lineBadges, marked, textColor } from './nested/paint';
