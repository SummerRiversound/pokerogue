import { describe, expect, it } from "vitest";
import { arrowsByPosition, arrowToward, findOption, groupAround, keysFor } from "../../../scripts/terminal/find-option";

describe("Terminal client - finding an option by name", () => {
  const options = ["이상해씨 3", "파이리 3", "꼬부기 3", "Pikachu 5", "-", "시작"];

  it("finds the first option containing the query, ignoring case", () => {
    expect(findOption(options, "pika", 0)).toBe(3);
    expect(findOption(options, "파이", 0)).toBe(1);
  });

  it("starts after the current option and wraps around, so searching again finds the next match", () => {
    const repeated = ["파이리 3", "꼬부기 3", "파이어 4"];
    expect(findOption(repeated, "파이", 0)).toBe(2);
    expect(findOption(repeated, "파이", 2)).toBe(0);
  });

  it("returns undefined when nothing matches or the query is blank", () => {
    expect(findOption(options, "뮤츠", 0)).toBeUndefined();
    expect(findOption(options, "  ", 0)).toBeUndefined();
  });
});

describe("Terminal client - walking the cursor to a search match", () => {
  // A nine-column grid of 22 starters (the last row holds four), then a column of three buttons
  const groups = [
    { count: 22, columns: 9 },
    { count: 3, columns: 1 },
  ];

  it("finds the group an option is in, so a search stays inside the cursor's group", () => {
    expect(groupAround(groups, 25, 4)).toEqual({ start: 0, count: 22, columns: 9 });
    expect(groupAround(groups, 25, 23)).toEqual({ start: 22, count: 3, columns: 1 });
    expect(groupAround(undefined, 6, 4)).toEqual({ start: 0, count: 6, columns: 1 });
  });

  it("goes up a row before across, and across before down, so it never steps past the short last row", () => {
    // From the last row (column 1) to row 0 column 7: up first
    expect(arrowToward(groups, 25, 19, 7)).toBe("up");
    // From row 0 column 7 to the last row column 2: across first, then down
    expect(arrowToward(groups, 25, 7, 20)).toBe("left");
    expect(arrowToward(groups, 25, 2, 20)).toBe("down");
    expect(arrowToward(groups, 25, 3, 4)).toBe("right");
  });

  it("goes up and down in a list, and gives up when the target is reached or in another group", () => {
    expect(arrowToward(groups, 25, 22, 24)).toBe("down");
    expect(arrowToward(groups, 25, 24, 22)).toBe("up");
    expect(arrowToward(groups, 25, 5, 5)).toBeUndefined();
    expect(arrowToward(groups, 25, 5, 23)).toBeUndefined();
  });
});

describe("Terminal client - heading for a clicked option in another group", () => {
  it("goes along the axis that is further away on screen first, counting a row as four columns", () => {
    expect(arrowsByPosition({ row: 5, col: 10 }, { row: 5, col: 60 })).toEqual(["right"]);
    expect(arrowsByPosition({ row: 5, col: 60 }, { row: 4, col: 10 })).toEqual(["left", "up"]);
    expect(arrowsByPosition({ row: 2, col: 10 }, { row: 9, col: 20 })).toEqual(["down", "right"]);
    expect(arrowsByPosition({ row: 9, col: 10 }, { row: 7, col: 14 })).toEqual(["up", "right"]);
    expect(arrowsByPosition({ row: 3, col: 3 }, { row: 3, col: 3 })).toEqual([]);
  });
});

describe("Terminal client - key help", () => {
  const keys: [string, string][] = [
    ["↑↓←→", "move"],
    ["Space", "select"],
    ["Esc", "back"],
    ["/", "search"],
    ["T", "look"],
    ["Q", "quit"],
  ];
  const shown = (screen: Parameters<typeof keysFor>[1]) =>
    keysFor(keys, screen, { arrows: "↑↓←→", back: "Esc", search: "/", select: ["Space"] }).map(([key]) => key);

  it("offers search only in a group long enough to need it", () => {
    const menu = { options: ["Fight", "Ball", "Pokémon", "Run"], cursor: 0, groups: [{ count: 4, columns: 2 }] };
    expect(shown(menu)).toEqual(["↑↓←→", "Space", "Esc", "T", "Q"]);
    const starters = Array.from({ length: 27 }, (_, i) => `Starter ${i}`);
    const grid = {
      options: [...starters, "Start"],
      cursor: 3,
      groups: [
        { count: 27, columns: 9 },
        { count: 1, columns: 1 },
      ],
    };
    expect(shown(grid)).toEqual(["↑↓←→", "Space", "Esc", "/", "T", "Q"]);
    // The cursor on Start, a group of one: nothing to search there
    expect(shown({ ...grid, cursor: 27 })).not.toContain("/");
  });

  it("drops moving and selecting where the screen has no cursor, but a screen of its own still goes back", () => {
    // An empty list (no runs yet) is left with Esc
    expect(shown({ options: [] })).toEqual(["Esc", "T", "Q"]);
    // The battle's message box, still typing, describes no screen of its own: nothing to go back from
    expect(shown({})).toEqual(["T", "Q"]);
    expect(shown(undefined)).toEqual(["T", "Q"]);
  });

  it("drops going back on a screen that ignores the cancel button", () => {
    const biomes = { options: ["Grassy Field", "Metropolis", "Lake"], cursor: 0, blocksCancel: true };
    expect(shown(biomes)).toEqual(["↑↓←→", "Space", "T", "Q"]);
  });

  it("keeps the arrows on a scrolling screen with no cursor, where they scroll", () => {
    const stats = {
      options: Array.from({ length: 30 }, (_, i) => `Stat ${i}`),
      groups: [{ count: 30, columns: 2, shownRows: { first: 0, count: 9 } }],
    };
    expect(shown(stats)).toEqual(["↑↓←→", "Esc", "T", "Q"]);
  });
});
