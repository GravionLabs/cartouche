// The notices of the reader of PlantUML class diagrams.

/** What is left out, in the order the notes are given. */
export const NOTES = {
  skinparam: 'Skin parameters are left out.',
  hide: 'The "hide" commands are left out.',
  show: 'The "show" commands are left out.',
  styles: 'Styles are left out.',
  themes: 'Themes are left out.',
  includes: 'Includes are left out; nothing is loaded.',
  defines: 'Definitions of the preprocessor are left out.',
  pragmas: 'Settings of the preprocessor ("!pragma") are left out.',
  stereotypes: 'Only the first stereotype of a class is kept.',
  packageStereotypes: 'Stereotypes of packages and relations are left out.',
  colors: 'Colors and styles of single elements are left out.',
  links: 'Links are left out.',
  tags: 'Tags are left out.',
  visibility: 'The visibility marks of classes are left out.',
  separators: 'Separators within classes are left out; their members are kept.',
  notes: 'Notes that belong to no class, and notes on a relation, are left out.',
  associationClasses: 'Association classes are left out; their classes are kept.',
  lollipops: 'Lollipop interfaces are left out.',
  hidden: 'Hidden arrows are left out.',
  plainEnds:
    'The ends "+", "#", "x" and "}" of relations are left out; these are read as plain associations.',
  dashed:
    'A dashed line without an arrow is read as a dependency, a dashed diamond as a solid one.',
  twoWay: 'The second end of a two-way arrow is left out.',
  qualifiers: 'Qualifiers of associations are left out.',
  together: 'The "together" groups are left out; their classes are kept.',
  remove: 'The "remove" and "restore" commands are left out.',
  scale: 'The scale is left out.',
  headers: 'Headers and footers are left out.',
  legends: 'Legends are left out.',
  captions: 'Captions are left out.',
} as const;
export type Note = keyof typeof NOTES;
