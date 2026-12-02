import { describe, expect, it } from "vitest";
import { findOption } from "../../../scripts/terminal/find-option";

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
