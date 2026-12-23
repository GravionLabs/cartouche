import {
  COMPONENT_DIAGRAM_KIND,
  COMPONENT_DIAGRAM_VERSION,
  parseComponentDiagram,
  serializeComponentDiagram,
  serializeComponentDiagramJson,
} from '@gravionlabs/cartouche-uml';
import { describe } from 'vitest';
import { itRefusesBadInput, itRoundTrips } from '../testing-arbitraries';
import { diagrams } from './arbitraries';
import { FIELDS } from './fields';

describe('component diagram file, property-based', () => {
  itRoundTrips(diagrams, parseComponentDiagram, serializeComponentDiagram);
  itRefusesBadInput(
    diagrams,
    parseComponentDiagram,
    serializeComponentDiagram,
    { kind: COMPONENT_DIAGRAM_KIND, version: COMPONENT_DIAGRAM_VERSION, name: 'A' },
    [...new Set(Object.values(FIELDS).flat())],
  );
});

describe('component diagram JSON, property-based', () => {
  itRoundTrips(diagrams, parseComponentDiagram, serializeComponentDiagramJson);
});
