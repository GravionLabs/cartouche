// The fields of each mapping of the file, in the order they are written. The reader refuses any other,
// and a test keeps the JSON Schema in step with these lists.

export const FIELDS = {
  diagram: [
    'kind',
    'version',
    'name',
    'description',
    'numbered',
    'participants',
    'groups',
    'messages',
    'notes',
    'annotations',
  ],
  participant: ['id', 'name', 'kind'],
  group: ['id', 'name', 'color', 'participants'],
  message: ['id', 'from', 'to', 'text', 'kind', 'activate'],
  fragment: ['fragment', 'label', 'messages', 'else'],
  branch: ['label', 'messages'],
  reference: ['id', 'ref', 'over', 'file'],
  note: ['on', 'after', 'text'],
} as const;
