import { describe, expect, it } from "vitest";
import { arrowsByPosition, arrowToward, findOption, groupAround } from "../../../scripts/terminal/find-option";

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
