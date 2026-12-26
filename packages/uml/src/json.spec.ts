// The JSON copy of every UML kind (ADR 0005): a fixed form, the same model back, and fit for the schema.

import { Ajv2020 } from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import {
  createKindRegistry,
  openDocument,
  readYaml,
  writeJson,
} from '@gravionlabs/cartouche-format';
import { classDiagramKind, sequenceDiagramKind } from '@gravionlabs/cartouche-uml';
import orderDomain from '../../../docs/examples/order-domain.uml.yaml?raw';
import placeOrder from '../../../docs/examples/place-order.uml.yaml?raw';
import activitySchema from '../../../docs/specs/activity-diagram.schema.json';
import classSchema from '../../../docs/specs/class-diagram.schema.json';
import componentSchema from '../../../docs/specs/component-diagram.schema.json';
import deploymentSchema from '../../../docs/specs/deployment-diagram.schema.json';
import sequenceSchema from '../../../docs/specs/sequence-diagram.schema.json';
import stateSchema from '../../../docs/specs/state-diagram.schema.json';
import umlSchema from '../../../docs/specs/uml.schema.json';
import useCaseSchema from '../../../docs/specs/use-case-diagram.schema.json';

const registry = createKindRegistry([classDiagramKind, sequenceDiagramKind]);
const kindSchemas = [
  classSchema,
  sequenceSchema,
  stateSchema,
  activitySchema,
  componentSchema,
  useCaseSchema,
  deploymentSchema,
];
// Added without a name of their own: each is found by its `$id`, against which the relative `$ref`s of
// `uml.schema.json` resolve.
const ajv = new Ajv2020();
for (const schema of kindSchemas) ajv.addSchema(schema);
const validate = ajv.compile(umlSchema);

describe('the address of the UML schemas', () => {
  it.each([
    ['uml', umlSchema],
    ['class-diagram', classSchema],
    ['sequence-diagram', sequenceSchema],
    ['state-diagram', stateSchema],
    ['activity-diagram', activitySchema],
    ['component-diagram', componentSchema],
    ['use-case-diagram', useCaseSchema],
    ['deployment-diagram', deploymentSchema],
  ])('is that of the site for %s', (name, schema) => {
    expect(schema.$id).toBe(`https://gravionlabs.github.io/cartouche/schemas/${name}.schema.json`);
  });
});

describe.each([
  ['a class diagram', orderDomain],
  ['a sequence diagram', placeOrder],
])('the JSON copy of %s', (_, sample) => {
  const { kind, model } = openDocument(sample, registry);
  const copy = async () => {
    const exporter = kind.exporters.find(({ id }) => id === 'json')!;
    const [file, ...more] = await exporter.export(model, { baseName: 'order' });
    expect(more).toEqual([]);
    return file!;
  };

  it('is a file named *.uml.json', async () => {
    expect(await copy()).toMatchObject({ name: 'order.uml.json', mediaType: 'application/json' });
    expect(kind.filePatterns).toEqual(['*.uml.yaml', '*.uml.json']);
  });

  it('has the keys of the YAML form in its order, in the fixed form', async () => {
    const { content } = await copy();

    // Compared as text, which keeps the order of the keys.
    expect(content).toBe(writeJson(readYaml(kind.serialize(model)) as object));
  });

  it('reads back as the same model, and writes the same bytes', async () => {
    const content = (await copy()).content as string;
    const read = openDocument(content, registry);

    expect(read.model).toEqual(model);
    expect(read.kind.serialize(read.model)).toBe(kind.serialize(model));
  });

  it('fits the JSON Schema', async () => {
    expect(validate(JSON.parse((await copy()).content as string))).toBe(true);
  });
});
