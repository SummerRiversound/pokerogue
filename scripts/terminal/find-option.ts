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
type Groups = readonly { count: number; columns: number; shownRows?: unknown }[] | undefined;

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

/**
 * The arrows that head from one place on screen toward another, for a target in another group, where only the
 * drawing says how the groups sit: first along the axis that is further away, then along the other one if it is
 * off too. A row counts as four columns, since cells are wider than they are tall.
 * @returns The arrows to try in order; none when both places are the same
 */
export function arrowsByPosition(
  from: { row: number; col: number },
  to: { row: number; col: number },
): ("up" | "down" | "left" | "right")[] {
  const down = to.row - from.row;
  const right = (to.col - from.col) / 4;
  const vertical = down === 0 ? [] : [down > 0 ? ("down" as const) : ("up" as const)];
  const horizontal = right === 0 ? [] : [right > 0 ? ("right" as const) : ("left" as const)];
  return Math.abs(right) > Math.abs(down) ? [...horizontal, ...vertical] : [...vertical, ...horizontal];
}

/** Search pays off only in a group too long to walk with the arrows at a glance */
const SEARCHABLE = 10;

/** Which of the key help's keys move, go back, search and select */
export interface KeyRoles {
  arrows: string;
  back: string;
  search: string;
  /** Keys that act on the highlighted option (select, start) */
  select: readonly string[];
}

/**
 * Keep the key help to the keys that do something on this screen. With no cursor there is nothing to select, and
 * the arrows only scroll a screen that scrolls (game stats); a screen of its own (it lists options, maybe none, as
 * an empty run history does) is still left with back, while the battle's message box is not, nor a screen that
 * ignores the cancel button (the Map's biome choice). `/` searches only a group of {@linkcode SEARCHABLE} or more
 * options.
 * @param keys - Every key the help can name, by the key as shown
 * @param screen - The screen's options, cursor and groups, and whether it ignores the cancel button
 * @returns The keys to show, in the order given
 */
export function keysFor<T extends [key: string, does: string]>(
  keys: readonly T[],
  screen: { options?: readonly string[]; cursor?: number; groups?: Groups; blocksCancel?: boolean } | undefined,
  roles: KeyRoles,
): T[] {
  const goesBack = !screen?.blocksCancel;
  const total = screen?.options?.length ?? 0;
  if (screen?.cursor === undefined || total === 0) {
    const scrolls = screen?.groups?.some(group => group.shownRows) ?? false;
    const ownScreen = screen?.options !== undefined;
    return keys.filter(
      ([key]) =>
        !roles.select.includes(key)
        && key !== roles.search
        && (key !== roles.arrows || scrolls)
        && (key !== roles.back || (ownScreen && goesBack)),
    );
  }
  const searchable = groupAround(screen.groups, total, screen.cursor).count >= SEARCHABLE;
  return keys.filter(([key]) => (searchable || key !== roles.search) && (goesBack || key !== roles.back));
}
