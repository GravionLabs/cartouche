import {
  DATA_FLOW_DIAGRAM_KIND,
  DATA_FLOW_DIAGRAM_VERSION,
  parseDataFlowDiagram,
  serializeDataFlowDiagram,
  serializeDataFlowDiagramJson,
} from '@gravionlabs/cartouche-dfd';
import { itRefusesBadInput, itRoundTrips } from '@gravionlabs/cartouche-format/testing/arbitraries';
import { describe } from 'vitest';
import { FIELDS } from './fields';
import { diagrams } from './testing-diagrams';

describe('data flow diagram file, property-based', () => {
  itRoundTrips(diagrams, parseDataFlowDiagram, serializeDataFlowDiagram);
  itRefusesBadInput(
    diagrams,
    parseDataFlowDiagram,
    serializeDataFlowDiagram,
    { kind: DATA_FLOW_DIAGRAM_KIND, version: DATA_FLOW_DIAGRAM_VERSION, name: 'A' },
    [...new Set(Object.values(FIELDS).flat())],
  );
});

describe('data flow diagram JSON, property-based', () => {
  itRoundTrips(diagrams, parseDataFlowDiagram, serializeDataFlowDiagramJson);
});
