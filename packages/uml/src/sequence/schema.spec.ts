import { Ajv2020 } from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import { ANNOTATION_FIELDS, NODE_COLORS, readYaml } from '@gravionlabs/cartouche-format';
import {
  FRAGMENT_KINDS,
  MESSAGE_KINDS,
  PARTICIPANT_KINDS,
  parseSequenceDiagram,
} from '@gravionlabs/cartouche-uml';
import activitySample from '../../../../testdata/activity-diagram/order.uml.yaml?raw';
import classSample from '../../../../docs/examples/order-domain.uml.yaml?raw';
import componentSample from '../../../../testdata/component-diagram/shop.uml.yaml?raw';
import deploymentSample from '../../../../testdata/deployment-diagram/shop.uml.yaml?raw';
import sample from '../../../../docs/examples/place-order.uml.yaml?raw';
import stateSample from '../../../../testdata/state-diagram/order.uml.yaml?raw';
import useCaseSample from '../../../../testdata/use-case-diagram/shop.uml.yaml?raw';
import activitySchema from '../../../../docs/specs/activity-diagram.schema.json';
import classSchema from '../../../../docs/specs/class-diagram.schema.json';
import componentSchema from '../../../../docs/specs/component-diagram.schema.json';
import deploymentSchema from '../../../../docs/specs/deployment-diagram.schema.json';
import schema from '../../../../docs/specs/sequence-diagram.schema.json';
import stateSchema from '../../../../docs/specs/state-diagram.schema.json';
import umlSchema from '../../../../docs/specs/uml.schema.json';
import useCaseSchema from '../../../../docs/specs/use-case-diagram.schema.json';
import { FIELDS } from './fields';

const validate = new Ajv2020().compile(schema);
// The references of the schema for all kinds are file names beside it.
const validateUml = new Ajv2020()
  .addSchema(classSchema, 'class-diagram.schema.json')
  .addSchema(schema, 'sequence-diagram.schema.json')
  .addSchema(stateSchema, 'state-diagram.schema.json')
  .addSchema(activitySchema, 'activity-diagram.schema.json')
  .addSchema(componentSchema, 'component-diagram.schema.json')
  .addSchema(useCaseSchema, 'use-case-diagram.schema.json')
  .addSchema(deploymentSchema, 'deployment-diagram.schema.json')
  .compile(umlSchema);

const reads = (text: string): boolean => {
  try {
    parseSequenceDiagram(text);
    return true;
  } catch {
    return false;
  }
};

const HEAD = { kind: 'sequence-diagram', version: 1, name: 'A' };
const PARTICIPANT = { id: 'a', name: 'A', kind: 'actor' };
const MESSAGE = { id: 'm', from: 'a', to: 'a', kind: 'sync' };
const withParticipant = (fields: object) => ({
  ...HEAD,
  participants: [{ ...PARTICIPANT, ...fields }],
});
const withGroup = (fields: object) => ({ ...HEAD, groups: [{ id: 'g', name: 'G', ...fields }] });
const withMessage = (fields: object) => ({ ...HEAD, messages: [{ ...MESSAGE, ...fields }] });
const withFragment = (fields: object) => ({
  ...HEAD,
  messages: [{ fragment: 'alt', ...fields }],
});
const withRef = (fields: object) => ({
  ...HEAD,
  messages: [{ id: 'r', ref: 'Sign in', over: ['a'], ...fields }],
});
const withNote = (fields: object) => ({ ...HEAD, notes: [{ on: 'a', text: 't', ...fields }] });
const withAnnotation = (annotation: object) => ({ ...HEAD, annotations: [annotation] });

describe('the JSON Schema of sequence diagrams', () => {
  it('has the fields of the reader', () => {
    const { $defs, properties } = schema;
    const of = (definition: { properties: object }) => Object.keys(definition.properties);
    expect(Object.keys(properties)).toEqual(['$schema', ...FIELDS.diagram]);
    const names = [
      'participant',
      'group',
      'message',
      'fragment',
      'branch',
      'reference',
      'note',
    ] as const;
    for (const name of names) {
      expect({ [name]: of($defs[name]) }).toEqual({ [name]: FIELDS[name] });
    }
    // Every note leads to an element and has no position.
    expect({ note: of($defs.linkedNote), frame: of($defs.frame) }).toEqual({
      note: ANNOTATION_FIELDS.note.filter((field) => field !== 'position'),
      frame: ANNOTATION_FIELDS.frame,
    });
  });

  it('has the values of the reader', () => {
    const { $defs } = schema;
    expect($defs.participant.properties.kind.enum).toEqual(PARTICIPANT_KINDS);
    expect($defs.color.anyOf[0]!.enum).toEqual(NODE_COLORS);
    expect($defs.message.properties.kind.enum).toEqual(MESSAGE_KINDS);
    expect($defs.fragment.properties.fragment.enum).toEqual(FRAGMENT_KINDS);
  });

  it('accepts the sample', () => {
    expect(validate(readYaml(sample))).toBe(true);
  });

  it.each<[string, object]>([
    ['the head', HEAD],
    ['a $schema', { ...HEAD, $schema: 'x' }],
    ['a participant', withParticipant({})],
    ['a group without participants', withGroup({})],
    ['a group with a color', withGroup({ color: '#AbCdEf', participants: ['a'] })],
    ['a message', withMessage({ text: '', activate: false })],
    ['a fragment without messages', withFragment({ label: '' })],
    ['nested fragments', withFragment({ else: [{ messages: [{ fragment: 'par' }] }] })],
    [
      'a critical with options',
      withFragment({ fragment: 'critical', else: [{ label: 'timeout' }] }),
    ],
    ['a note', withNote({ after: '' })],
    ['a note over several participants', withNote({ on: ['a', 'b'] })],
    ['a reference', withRef({})],
    ['a reference with a file', withRef({ file: '../sign-in.uml.yaml' })],
    ['a reference with an empty file', withRef({ file: '' })],
    ['no annotations', { ...HEAD, annotations: [] }],
    [
      'a note with a target',
      withAnnotation({ id: 'n', type: 'note', text: 'N', to: 'a', color: 'red' }),
    ],
    ['a frame', withAnnotation({ id: 'f', type: 'frame', name: '', around: ['a'] })],
  ])('and the reader both accept %s', (_what, document) => {
    expect(validate(document)).toBe(true);
    expect(validateUml(document)).toBe(true);
    expect(reads(JSON.stringify(document))).toBe(true);
  });

  it.each<[string, object]>([
    ['no kind', { version: 1, name: 'A' }],
    ['another version', { ...HEAD, version: 2 }],
    ['an empty name', { ...HEAD, name: '' }],
    ['an unknown field', { ...HEAD, other: 1 }],
    ['null for a list', { ...HEAD, messages: null }],
    ['a participant without kind', withParticipant({ kind: undefined })],
    ['an unknown kind of participant', withParticipant({ kind: 'queue' })],
    ['a group without name', withGroup({ name: undefined })],
    ['a group with an unknown color', withGroup({ color: 'mauve' })],
    ['a group with an empty id of a participant', withGroup({ participants: [''] })],
    ['a group with an unknown field', withGroup({ groups: [] })],
    ['a message without target', withMessage({ to: undefined })],
    ['an unknown kind of message', withMessage({ kind: 'call' })],
    ['a text as activate', withMessage({ activate: 'yes' })],
    ['a message with a fragment field', withMessage({ fragment: 'opt' })],
    ['an unknown kind of fragment', withFragment({ fragment: 'ref' })],
    ['an unknown field of a branch', withFragment({ else: [{ other: 1 }] })],
    ['a reference without id', withRef({ id: undefined })],
    ['a reference with an empty text', withRef({ ref: '' })],
    ['a reference without participants', withRef({ over: undefined })],
    ['a reference over nobody', withRef({ over: [] })],
    ['a reference over an empty id', withRef({ over: [''] })],
    ['a reference with a sender', withRef({ from: 'a' })],
    ['a note without text', withNote({ text: undefined })],
    ['a note at nobody', withNote({ on: [] })],
    ['a note at an empty id', withNote({ on: [''] })],
    ['an empty anchor of a note', withNote({ on: '' })],
    ['an annotation without target', withAnnotation({ id: 'n', type: 'note', text: 'N' })],
    [
      'an annotation with an empty target',
      withAnnotation({ id: 'n', type: 'note', text: 'N', to: '' }),
    ],
    [
      'an annotation with a position',
      withAnnotation({ id: 'n', type: 'note', text: 'N', to: 'a', position: { x: 0, y: 0 } }),
    ],
    ['a frame without elements', withAnnotation({ id: 'f', type: 'frame', around: [] })],
    ['a frame with a target', withAnnotation({ id: 'f', type: 'frame', around: ['a'], to: 'a' })],
  ])('and the reader both refuse %s', (_what, document) => {
    const json = JSON.stringify(document);
    expect(validate(JSON.parse(json))).toBe(false);
    expect(validateUml(JSON.parse(json))).toBe(false);
    expect(reads(json)).toBe(false);
  });
});

describe('the JSON Schema of all UML diagrams', () => {
  it('picks the schema by "kind"', () => {
    expect(validateUml(readYaml(classSample))).toBe(true);
    expect(validateUml(readYaml(sample))).toBe(true);
    expect(validateUml(readYaml(stateSample))).toBe(true);
    expect(validateUml(readYaml(activitySample))).toBe(true);
    expect(validateUml(readYaml(componentSample))).toBe(true);
    expect(validateUml(readYaml(useCaseSample))).toBe(true);
    expect(validateUml(readYaml(deploymentSample))).toBe(true);
    expect(validateUml({ kind: 'other', version: 1, name: 'A' })).toBe(false);
    expect(validateUml({ ...HEAD, classes: [] })).toBe(false);
  });
});
