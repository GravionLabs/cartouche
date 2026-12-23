// Adding an element beside the selected one by key and naming it, for the kinds that can do so.
import type { Rect } from '@gravionlabs/cartouche-format';
import type { RenameCanvas, RenameInPlace } from './rename-in-place';

/**
 * Adds with `add` beside the one selected element, selects the new one, opens the field of its name
 * and says so. Nothing happens without exactly one selected element that `has` knows.
 */
export function addBeside<M>(
  of: RenameCanvas<M>,
  renaming: RenameInPlace<M>,
  add: (model: M, beside: string) => { diagram: M; id?: string },
): void {
  const [beside, ...more] = of.selection.ids();
  if (beside === undefined || more.length > 0 || !of.has(beside)) return;
  let id: string | undefined;
  of.store.apply((model) => {
    const result = add(model, beside);
    id = result.id;
    return result.diagram;
  });
  if (id === undefined) return;
  of.selection.set([id]);
  const area: Rect = of.areaOf(id);
  of.canvas().revealWhenDrawn(area);
  renaming.nameAdded(id);
  of.announce(
    `${of.nameOf(id)} added beside ${of.nameOf(beside)}. Type its name, then press Enter.`,
  );
}
