// The legend of the SVG as rows of the one over the canvas.
import {
  DATA_FLOW_LEGEND,
  DATA_FLOW_MARKERS,
  type DataFlowLegend,
  dataFlowOutline,
} from '@gravionlabs/cartouche-dfd';
import type { LegendRow } from '../relation-legend';

const { width, height } = DATA_FLOW_LEGEND.swatch;
/** Room for the stroke around a sample. */
const BLEED = 1;
const SAMPLE = { x: BLEED, y: BLEED, width: width - 2 * BLEED, height: height - 2 * BLEED };

/** No rows for a diagram without elements, which has no legend. */
export const legendRowsOf = (legend: DataFlowLegend | undefined): readonly LegendRow[] =>
  (legend?.entries ?? []).map(({ look, text }) => {
    if (look !== 'flow' && look !== 'crossing') {
      const { lines } = dataFlowOutline(look, SAMPLE);
      return { kind: look, name: text, line: lines, dashed: look === 'boundary', ends: [] };
    }
    const name = look === 'flow' ? 'arrow' : 'crossing';
    const { path, fill, refX, refY } = DATA_FLOW_MARKERS[name];
    const [end, middle] = [width - BLEED, height / 2];
    return {
      kind: look,
      name: text,
      line: `M${BLEED} ${middle}H${end}`,
      ends: [{ name, path, fill, transform: `translate(${end - refX} ${middle - refY})` }],
    };
  });
