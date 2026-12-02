import { describe, expect, it } from "vitest";
import {
  displayWidth,
  type Frame,
  LOOKS,
  type LookLabels,
  renderLook,
  stripAnsi,
} from "../../../scripts/terminal/looks";

const labels: LookLabels = {
  title: "포켓로그",
  battle: "전투",
  log: "기록",
  actions: "행동",
  you: "나",
  foe: "상대",
  next: "▼ Enter",
};

const frame: Frame = {
  status: ["웨이브 3", "₽1,240"],
  field: [
    { foe: true, name: "구구", level: 3, hp: 6, maxHp: 14 },
    { foe: false, name: "이상해씨", level: 6, hp: 19, maxHp: 22, status: "독" },
  ],
  log: ["야생 구구의 모래뿌리기!", "이상해씨의 덩굴채찍! 효과는 굉장했다!"],
  prompt: "이상해씨는 무엇을 할까?",
  options: ["싸운다", "볼", "포켓몬", "도망간다"],
  cursor: 0,
  details: ["뚜꾸리, 염버니", "7/10"],
  waiting: false,
  footer: {
    kind: "keys",
    keys: [
      ["↑↓←→", "이동"],
      ["Enter", "선택"],
    ],
  },
};

describe("Terminal client - screen looks", () => {
  it("counts Korean and other wide characters as two columns and ignores colour codes", () => {
    expect(displayWidth("이상해씨 3")).toBe(10);
    expect(displayWidth("\u001b[1mHP\u001b[0m 19/22")).toBe(8);
  });

  for (const look of LOOKS) {
    it(`${look} never draws a line wider than the terminal, even for a long option`, () => {
      const long = { ...frame, options: [...frame.options, "아주 긴 이름의 선택지 ".repeat(10)] };
      for (const line of renderLook(look, long, labels, 60).split("\n")) {
        expect(displayWidth(line)).toBeLessThanOrEqual(60);
      }
    });

    it(`${look} shows every option, the field and the newest message`, () => {
      const text = stripAnsi(renderLook(look, frame, labels, 80));
      for (const expected of [...frame.options, "구구", "이상해씨", "효과는 굉장했다!", "19/22"]) {
        expect(text).toContain(expected);
      }
    });
  }

  it("panels closes every boxed line at the same column", () => {
    const boxed = stripAnsi(renderLook("panels", frame, labels, 70))
      .split("\n")
      .filter(line => /^[│┌├└]/.test(line));
    expect(boxed.length).toBeGreaterThan(5);
    for (const line of boxed) {
      expect(displayWidth(line)).toBe(70);
    }
  });
});
