/** What one field shows for several elements. */
export interface CommonValue<V> {
  /** The value all of them have; `undefined` where they differ, and where none has one. */
  readonly value: V | undefined;
  /** Whether their values differ. */
  readonly mixed: boolean;
}

/** The value of the elements, or that they differ; `undefined` for no element at all. */
export function commonValue<T, V>(
  elements: readonly T[],
  of: (element: T) => V | undefined,
): CommonValue<V> | undefined {
  if (elements.length === 0) return undefined;
  const [first, ...others] = elements.map(of);
  const mixed = others.some((value) => value !== first);
  return { value: mixed ? undefined : first, mixed };
}
