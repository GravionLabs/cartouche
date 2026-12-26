import {
  MIND_MAP_KIND,
  MIND_MAP_VERSION,
  parseMindMap,
  serializeMindMap,
  serializeMindMapJson,
} from '@gravionlabs/cartouche-mindmap';
import { describe } from 'vitest';
import { FIELDS } from './fields';
import { itRefusesBadInput, itRoundTrips } from './testing-arbitraries';
import { mindMaps } from './testing-diagrams';

describe('mind map file, property-based', () => {
  itRoundTrips(mindMaps, parseMindMap, serializeMindMap);
  itRefusesBadInput(
    mindMaps,
    parseMindMap,
    serializeMindMap,
    { kind: MIND_MAP_KIND, version: MIND_MAP_VERSION, name: 'A' },
    [...new Set(Object.values(FIELDS).flat())],
  );
});

describe('mind map JSON, property-based', () => {
  itRoundTrips(mindMaps, parseMindMap, serializeMindMapJson);
});
