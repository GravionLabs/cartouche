// The fields of each mapping of the file, in the order they are written. The reader refuses any other,
// and a test keeps the JSON Schema in step with these lists.

export const FIELDS = {
  diagram: [
    'kind',
    'version',
    'name',
    'description',
    'direction',
    'spacing',
    'entities',
    'relationships',
    'annotations',
  ],
  entity: ['id', 'name', 'description', 'attributes', 'color', 'position'],
  attribute: ['name', 'type', 'key', 'foreign', 'unique', 'optional'],
  relationship: ['id', 'from', 'to', 'label', 'identifying', 'cardinality', 'bends'],
  cardinality: ['from', 'to'],
  point: ['x', 'y'],
} as const;
