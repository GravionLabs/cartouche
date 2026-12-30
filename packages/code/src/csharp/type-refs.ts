// What the text of a C# type says: its name, whether it is a collection, and its nullable mark. Which
// type of the diagram a name means is decided in ../relations.ts.

import type { CodeTypeRef } from '../model';

/** Deeper than any real type; what is nested deeper is not looked at. */
const MAX_DEPTH = 32;

/** Words for types that no file declares. */
const PREDEFINED: ReadonlySet<string> = new Set(
  'bool byte sbyte char decimal double float int uint nint nuint long ulong short ushort object string void dynamic'.split(
    ' ',
  ),
);

/** The collections of .NET that hold their one type argument, by name and number of type parameters. */
const COLLECTIONS: ReadonlySet<string> = new Set(
  [
    'List IList IReadOnlyList ICollection IReadOnlyCollection IEnumerable IAsyncEnumerable IQueryable',
    'HashSet ISet IReadOnlySet SortedSet FrozenSet Queue Stack LinkedList',
    'Collection ReadOnlyCollection ObservableCollection ReadOnlyObservableCollection ReadOnlySet',
    'ImmutableArray ImmutableList ImmutableHashSet ImmutableSortedSet ImmutableQueue ImmutableStack',
    'IImmutableList IImmutableSet IImmutableQueue IImmutableStack',
    'ConcurrentBag ConcurrentQueue ConcurrentStack BlockingCollection',
    'Span ReadOnlySpan Memory ReadOnlyMemory',
  ]
    .join(' ')
    .split(' ')
    .map((name) => `${name}~1`),
);

/** The dictionaries of .NET, of which the values count. */
const DICTIONARIES: ReadonlySet<string> = new Set(
  'Dictionary IDictionary IReadOnlyDictionary SortedDictionary SortedList OrderedDictionary ConcurrentDictionary ReadOnlyDictionary FrozenDictionary ImmutableDictionary ImmutableSortedDictionary IImmutableDictionary Lookup ILookup'
    .split(' ')
    .map((name) => `${name}~2`),
);

const NOTHING: CodeTypeRef = { path: [], nullable: false, parts: [] };

/** A text on its way to be read. */
interface Reading {
  readonly tokens: readonly string[];
  at: number;
}

/** A type text as `readMembers` gives it; of a text that is no type, what can be told. */
export function typeRef(text: string): CodeTypeRef {
  const tokens = text.match(/::|@?[\p{L}\p{Nl}_][\p{L}\p{N}\p{M}\p{Pc}]*|\S/gu) ?? [];
  return read({ tokens, at: 0 }, 0);
}

function read(reading: Reading, depth: number): CodeTypeRef {
  if (depth > MAX_DEPTH) return NOTHING;
  const { tokens } = reading;
  while (['ref', 'readonly', 'scoped'].includes(tokens[reading.at]!)) reading.at++;
  return suffixed(
    reading,
    tokens[reading.at] === '(' ? tuple(reading, depth) : named(reading, depth),
  );
}

function tuple(reading: Reading, depth: number): CodeTypeRef {
  const parts: CodeTypeRef[] = [];
  do {
    reading.at++;
    parts.push(read(reading, depth + 1));
    // The name of an element.
    if (isName(reading.tokens[reading.at])) reading.at++;
  } while (reading.tokens[reading.at] === ',');
  if (reading.tokens[reading.at] === ')') reading.at++;
  return { path: [], nullable: false, parts };
}

function named(reading: Reading, depth: number): CodeTypeRef {
  const { tokens } = reading;
  let absolute = false;
  if (tokens[reading.at + 1] === '::') {
    // `X::Y` of an alias of a namespace reads as `X.Y`.
    absolute = tokens[reading.at] === 'global';
    if (absolute) reading.at += 2;
  }
  const path: string[] = [];
  let parts: CodeTypeRef[] = [];
  while (isName(tokens[reading.at])) {
    const name = tokens[reading.at++]!;
    parts = tokens[reading.at] === '<' ? typeArguments(reading, depth) : [];
    const plain = name.replace(/^@/, '');
    path.push(parts.length > 0 ? `${plain}~${parts.length}` : plain);
    if (tokens[reading.at] !== '.' && tokens[reading.at] !== '::') break;
    reading.at++;
  }
  if (path.length === 1 && PREDEFINED.has(tokens[reading.at - 1]!)) return NOTHING;

  const last = path.at(-1);
  const ofSystem = path.length === 1 || path[0] === 'System';
  if (ofSystem && last === 'Nullable~1') return { ...parts[0]!, nullable: true };
  const element = !ofSystem
    ? undefined
    : COLLECTIONS.has(last!)
      ? parts[0]
      : DICTIONARIES.has(last!)
        ? parts[1]
        : undefined;
  return {
    path,
    ...(absolute && { absolute }),
    nullable: false,
    ...(element && { element }),
    // Each type once: a copy at every level of a deep type would grow without end.
    parts: parts.filter((part) => part !== element),
  };
}

function typeArguments(reading: Reading, depth: number): CodeTypeRef[] {
  const found: CodeTypeRef[] = [];
  do {
    reading.at++;
    found.push(read(reading, depth + 1));
  } while (reading.tokens[reading.at] === ',' && depth < MAX_DEPTH);
  if (reading.tokens[reading.at] === '>') reading.at++;
  return found;
}

/** `?`, `*` and the brackets of an array after a type. */
function suffixed(reading: Reading, type: CodeTypeRef): CodeTypeRef {
  const { tokens } = reading;
  let result = type;
  let array = false;
  for (;;) {
    const token = tokens[reading.at];
    if (token === '?') {
      result = { ...result, nullable: true };
    } else if (token === '[') {
      while (reading.at < tokens.length && tokens[reading.at] !== ']') reading.at++;
      // An array of arrays is one collection, so that no chain of them grows.
      result = array
        ? { ...result, nullable: false }
        : { path: [], nullable: false, element: result, parts: [] };
      array = true;
    } else if (token !== '*') {
      return result;
    }
    reading.at++;
  }
}

const isName = (token: string | undefined): boolean =>
  token !== undefined && /^@?[\p{L}\p{Nl}_]/u.test(token);
