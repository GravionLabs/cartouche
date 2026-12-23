// The fields of each mapping of the file, in the order they are written. The reader refuses any other,
// and a test keeps the JSON Schema in step with these lists.

export const FIELDS = {
  diagram: ['kind', 'version', 'name', 'description', 'direction', 'spacing', 'nodes', 'flows'],
  node: ['id', 'type', 'name', 'description', 'color', 'position'],
  flow: ['id', 'from', 'to', 'guard'],
  point: ['x', 'y'],
} as const;
