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
    'lanes',
    'nodes',
    'flows',
    'annotations',
  ],
  lane: ['id', 'name'],
  node: ['id', 'type', 'name', 'description', 'color', 'position', 'lane'],
  flow: ['id', 'from', 'to', 'guard'],
  point: ['x', 'y'],
} as const;
