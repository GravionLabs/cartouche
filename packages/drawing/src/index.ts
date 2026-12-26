// What every drawn diagram needs, whatever its kind. The escaping and the blocks of Markdown and of Mermaid
// have entries of their own, `/markdown` and `/mermaid`: each has an `escape`.

export { alternativeText, count, sentence } from './alternative';
export { textSize } from './text';
export { MARGIN, svgDocument, type SvgHead } from './svg/document';
export { markerAttribute, markerDefs, OPEN_ARROW, type Marker } from './svg/markers';
export {
  distance,
  escapeXml,
  num,
  roundedPath,
  textElement,
  textLines,
  toward,
  type TextStyle,
} from './svg/markup';
export { FONT, THEMES, type SvgTheme } from './svg/theme';
export { accentColor } from './svg/accent';
export { cut, viewOf } from './svg/frame';
export { ACTOR_FIGURE, dot, lineLabel, type Side, socket } from './svg/shapes';
export { leaving, type Outline } from './route/outline';
export {
  freeOf,
  LABEL_REACH,
  labelPlace,
  placeAt,
  placesAround,
  segmentIndex,
  type Place,
} from './route/labels';
export { orthogonal, type Ends } from './route/orthogonal';
export { overlaps, RectIndex } from './route/rect-index';
export { byPair, LOOP, PARALLEL_GAP, pairOf, straightRoutes, type Link } from './route/straight';
export {
  layoutNested,
  nestedRoutes,
  type NestedDiagram,
  type NestedLayout,
  type Placeable,
} from './nested/layout';
export { ancestorsOf, type Nestable, type Nesting, nestingOf } from './nested/nesting';
export {
  drawNestedLines,
  linkLabels,
  obstacleIndex,
  type LinkLabel,
  type NestedLines,
  type Placed,
  type RoutedLink,
} from './nested/lines';
