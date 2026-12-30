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
    'nodes',
    'lines',
    'annotations',
  ],
  node: ['id', 'type', 'shape', 'text', 'color', 'position', 'parent'],
  line: ['id', 'from', 'to', 'text', 'style', 'arrow'],
  point: ['x', 'y'],
} as const;
