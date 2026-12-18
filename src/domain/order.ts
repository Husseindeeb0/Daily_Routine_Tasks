/**
 * Reordering helpers for drag and drop.
 *
 * Lists on screen often show only part of the full order (one section, one category).
 * mergeOrder puts a reordered part back into the full order: the positions the part's
 * items held stay theirs, filled in the new order, and every other item stays where it was.
 */
export function mergeOrder<T>(fullOrder: readonly T[], reorderedPart: readonly T[]): T[] {
  const part = new Set(reorderedPart);
  const out: T[] = [];
  let next = 0;
  for (const id of fullOrder) {
    if (part.has(id)) {
      // Fill this slot with the next item of the reordered part that's actually in the full list.
      while (next < reorderedPart.length && !fullOrder.includes(reorderedPart[next])) next++;
      out.push(next < reorderedPart.length ? reorderedPart[next++] : id);
    } else {
      out.push(id);
    }
  }
  return out;
}

/** Move one item from index `from` to index `to`, returning a new array. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const out = list.slice();
  if (from < 0 || from >= out.length) return out;
  const [item] = out.splice(from, 1);
  const target = Math.max(0, Math.min(out.length, to));
  out.splice(target, 0, item);
  return out;
}

/**
 * Where a dragged row lands. `centers` holds the resting center (y) of every row in list order,
 * `from` is the dragged row's index and `draggedCenter` its center now.
 * Returns the index the row would take if dropped there.
 */
export function dropIndex(centers: readonly number[], from: number, draggedCenter: number): number {
  let index = 0;
  for (let j = 0; j < centers.length; j++) {
    if (j === from) continue;
    if (centers[j] < draggedCenter) index++;
  }
  return index;
}
