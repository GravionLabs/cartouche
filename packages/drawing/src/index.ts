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
