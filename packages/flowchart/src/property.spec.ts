import {
  FLOWCHART_KIND,
  FLOWCHART_VERSION,
  parseFlowchart,
  serializeFlowchart,
  serializeFlowchartJson,
} from '@gravionlabs/cartouche-flowchart';
import { describe } from 'vitest';
import { FIELDS } from './fields';
import { itRefusesBadInput, itRoundTrips } from './testing-arbitraries';
import { flowcharts } from './testing-diagrams';

describe('flowchart file, property-based', () => {
  itRoundTrips(flowcharts, parseFlowchart, serializeFlowchart);
  itRefusesBadInput(
    flowcharts,
    parseFlowchart,
    serializeFlowchart,
    { kind: FLOWCHART_KIND, version: FLOWCHART_VERSION, name: 'A' },
    [...new Set(Object.values(FIELDS).flat())],
  );
});

describe('flowchart JSON, property-based', () => {
  itRoundTrips(flowcharts, parseFlowchart, serializeFlowchartJson);
});
