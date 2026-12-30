// The fields of each mapping of the file, in the order they are written. The reader refuses any other,
// and a test keeps the JSON Schema in step with these lists.

export const FIELDS = {
  diagram: ['kind', 'version', 'name', 'description', 'root', 'annotations'],
  node: ['id', 'text', 'color', 'children'],
} as const;
