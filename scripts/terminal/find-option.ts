/**
 * Find the next option whose text contains the query, so searching again moves on to the next match.
 * @param options - The options on screen
 * @param query - What the player typed; case is ignored
 * @param from - The current cursor; the search starts just after it and wraps around
 * @returns The index of the match, or `undefined` if nothing matches or the query is blank
 */
export function findOption(options: readonly string[], query: string, from: number): number | undefined {
  const wanted = query.trim().toLowerCase();
  if (!wanted) {
    return;
  }
  for (let step = 1; step <= options.length; step++) {
    const index = (from + step) % options.length;
    if (options[index].toLowerCase().includes(wanted)) {
      return index;
    }
  }
}

/** How a screen lays out its options: runs of `count` options, `columns` a row */
type Groups = readonly { count: number; columns: number }[] | undefined;

/**
 * @param groups - The screen's groups; without them the options are one list
 * @param total - How many options there are
 * @param index - An option's index
 * @returns Where the group holding that option starts, its size and its columns
 */
export function groupAround(
  groups: Groups,
  total: number,
  index: number,
): { start: number; count: number; columns: number } {
  let start = 0;
  for (const { count, columns } of groups ?? [{ count: total, columns: 1 }]) {
    if (index < start + count) {
      return { start, count, columns };
    }
    start += count;
  }
  return { start: 0, count: total, columns: 1 };
}

/**
 * The arrow that brings the cursor one step closer to `target` in the same group. Up comes before across and
 * across before down, so the cursor only ever crosses full rows: a grid's last row may be short, and the game
 * sends a step past it elsewhere.
 * @returns The arrow to press, or `undefined` when the cursor is there or the target is in another group
 */
export function arrowToward(
  groups: Groups,
  total: number,
  cursor: number,
  target: number,
): "up" | "down" | "left" | "right" | undefined {
  const { start, columns } = groupAround(groups, total, cursor);
  if (cursor === target || groupAround(groups, total, target).start !== start) {
    return;
  }
  const [row, col] = [Math.floor((cursor - start) / columns), (cursor - start) % columns];
  const [targetRow, targetCol] = [Math.floor((target - start) / columns), (target - start) % columns];
  if (targetRow < row) {
    return "up";
  }
  if (targetCol !== col) {
    return targetCol < col ? "left" : "right";
  }
  return "down";
}
