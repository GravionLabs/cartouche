import {
  DEPLOYMENT_DIAGRAM_KIND,
  DEPLOYMENT_DIAGRAM_VERSION,
  parseDeploymentDiagram,
  serializeDeploymentDiagram,
  serializeDeploymentDiagramJson,
} from '@gravionlabs/cartouche-uml';
import { describe } from 'vitest';
import { itRefusesBadInput, itRoundTrips } from '../testing-arbitraries';
import { diagrams } from './arbitraries';
import { FIELDS } from './fields';

describe('deployment diagram file, property-based', () => {
  itRoundTrips(diagrams, parseDeploymentDiagram, serializeDeploymentDiagram);
  itRefusesBadInput(
    diagrams,
    parseDeploymentDiagram,
    serializeDeploymentDiagram,
    { kind: DEPLOYMENT_DIAGRAM_KIND, version: DEPLOYMENT_DIAGRAM_VERSION, name: 'A' },
    [...new Set(Object.values(FIELDS).flat())],
  );
});

describe('deployment diagram JSON, property-based', () => {
  itRoundTrips(diagrams, parseDeploymentDiagram, serializeDeploymentDiagramJson);
});
