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
    'elements',
    'flows',
    'annotations',
  ],
  element: ['id', 'type', 'name', 'description', 'color', 'position', 'parent'],
  flow: ['id', 'from', 'to', 'text', 'protocol'],
  point: ['x', 'y'],
} as const;
