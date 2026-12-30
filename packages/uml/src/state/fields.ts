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
    'states',
    'transitions',
    'annotations',
  ],
  state: [
    'id',
    'type',
    'name',
    'description',
    'color',
    'position',
    'parent',
    'entry',
    'do',
    'exit',
  ],
  transition: ['id', 'from', 'to', 'trigger', 'guard', 'action'],
  point: ['x', 'y'],
} as const;
