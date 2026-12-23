import {
  parseUseCaseDiagram,
  serializeUseCaseDiagram,
  serializeUseCaseDiagramJson,
  USE_CASE_DIAGRAM_KIND,
  USE_CASE_DIAGRAM_VERSION,
} from '@gravionlabs/cartouche-uml';
import { describe } from 'vitest';
import { itRefusesBadInput, itRoundTrips } from '../testing-arbitraries';
import { diagrams } from './arbitraries';
import { FIELDS } from './fields';

describe('use case diagram file, property-based', () => {
  itRoundTrips(diagrams, parseUseCaseDiagram, serializeUseCaseDiagram);
  itRefusesBadInput(
    diagrams,
    parseUseCaseDiagram,
    serializeUseCaseDiagram,
    { kind: USE_CASE_DIAGRAM_KIND, version: USE_CASE_DIAGRAM_VERSION, name: 'A' },
    [...new Set(Object.values(FIELDS).flat())],
  );
});

describe('use case diagram JSON, property-based', () => {
  itRoundTrips(diagrams, parseUseCaseDiagram, serializeUseCaseDiagramJson);
});
