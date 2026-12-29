// Flowcharts for the specs of the exporters.

import {
  FLOWCHART_ARROWS,
  FLOWCHART_LINE_STYLES,
  FLOWCHART_SHAPES,
  type Flowchart,
  type FlowchartLine,
  type FlowchartNode,
} from './model';

const node = (id: string, more: Partial<FlowchartNode> = {}): FlowchartNode => ({
  id,
  type: 'node',
  text: id,
  ...more,
});

const styles = [undefined, ...FLOWCHART_LINE_STYLES];
const arrows = [undefined, ...FLOWCHART_ARROWS];

/** Every shape, every style with every arrow, groups in groups, and all that cannot be shown. */
export const everything: Flowchart = {
  kind: 'flowchart',
  version: 1,
  name: 'Every [feature]',
  description: 'What the writers\nknow.',
  direction: 'right-left',
  nodes: [
    ...FLOWCHART_SHAPES.map((shape) => node(shape, shape === 'process' ? {} : { shape })),
    node('outer', { type: 'group', color: 'teal' }),
    node('inner', { type: 'group', parent: 'outer' }),
    node('deep "step"', { parent: 'inner' }),
    node('empty', { type: 'group' }),
    node('astray', { parent: 'process' }),
    node('lost', { parent: 'gone' }),
  ],
  lines: [
    ...styles.flatMap((style) =>
      arrows.map((arrow): FlowchartLine => {
        const how = `${style ?? 'solid'} ${arrow ?? 'end'}`;
        return {
          id: how,
          from: 'process',
          to: 'decision',
          text: how,
          ...(style ? { style } : {}),
          ...(arrow ? { arrow } : {}),
        };
      }),
    ),
    { id: 'group', from: 'circle', to: 'outer' },
    { id: 'own', from: 'outer', to: 'deep "step"', text: 'in' },
    { id: 'self', from: 'outer', to: 'outer' },
    { id: 'self-empty', from: 'empty', to: 'empty' },
    { id: 'unknown', from: 'circle', to: 'gone', text: 'away' },
  ],
};
