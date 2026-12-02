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
