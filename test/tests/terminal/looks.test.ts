import { describe, expect, it } from "vitest";
import {
  displayWidth,
  type Frame,
  LOOKS,
  type LookLabels,
  onScreen,
  renderLook,
  renderLookWithHits,
  stripAnsi,
} from "../../../scripts/terminal/looks";

const labels: LookLabels = {
  title: "포켓로그",
  battle: "전투",
  log: "기록",
  message: "메시지",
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

    it(`${look} puts ▼ Enter on the message to continue and highlights no option while waiting for Enter`, () => {
      const waiting = { ...frame, waiting: true, prompt: "야생 구구는 쓰러졌다!" };
      const lines = stripAnsi(renderLook(look, waiting, labels, 80)).split("\n");
      expect(lines.some(line => line.includes("야생 구구는 쓰러졌다!") && line.includes(labels.next))).toBe(true);
      expect(lines.join("\n")).not.toMatch(/[▶❯] ?싸운다/);
    });

    it(`${look} wraps a long message onto more lines instead of cutting it, keeping ▼ Enter on its last line`, () => {
      const prompt =
        "계속 잡거나 부화시켜서 선택할 수 있는 성별, 특성, 폼 등의 폭을 넓힐 수 있습니다. 개체값도 점점 누적되어 높아집니다!";
      const lines = stripAnsi(renderLook(look, { ...frame, waiting: true, prompt }, labels, 60)).split("\n");
      const text = lines.join(" ");
      for (const word of prompt.split(" ")) {
        expect(text).toContain(word);
      }
      expect(lines.find(line => line.includes(labels.next))).toContain("높아집니다!");
    });

    it(`${look} marks the target being chosen on the field with ▶ before its name, and no other`, () => {
      const doubles: Frame = {
        ...frame,
        field: [
          { foe: true, name: "쌔비냥", gender: "♀", level: 3, hp: 9, maxHp: 9, targeted: true },
          { foe: true, name: "쌔비냥", gender: "♂", level: 2, hp: 8, maxHp: 8 },
          frame.field[1],
        ],
      };
      const lines = stripAnsi(renderLook(look, doubles, labels, 120)).split("\n");
      expect(lines.filter(line => /▶ ?쌔비냥/.test(line))).toEqual([expect.stringMatching(/▶ ?쌔비냥♀/)]);
    });

    it(`${look} shows every option, the field and the newest message`, () => {
      const text = stripAnsi(renderLook(look, frame, labels, 80));
      for (const expected of [...frame.options, "구구", "이상해씨", "효과는 굉장했다!", "19/22"]) {
        expect(text).toContain(expected);
      }
    });
  }

  for (const look of LOOKS) {
    it(`${look} draws a nine-column grid too wide for 80 columns a page of whole cells at a time, the cursor's`, () => {
      const names = [
        "이상해씨 1",
        "파이리 1",
        "꼬부기 1",
        "캐터피 1",
        "뿔충이 1",
        "구구 1",
        "꼬렛 1",
        "깨비참 1",
        "아보 1",
      ];
      const starters = [...names, ...names.map(name => name.replace(" 1", " 2"))];
      const { prompt: _, ...noPrompt } = frame;
      const grid = (cursor: number): Frame => ({
        ...noPrompt,
        field: [],
        log: [],
        options: [...starters, "랜덤", "시작"],
        groups: [
          { count: starters.length, columns: 9 },
          { count: 2, columns: 1 },
        ],
        cursor,
      });
      // The second cell of the second row: the first page, each name whole with its cost, » where the rows go on
      const first = stripAnsi(renderLook(look, grid(10), labels, 80)).split("\n");
      for (const line of first) {
        expect(displayWidth(line)).toBeLessThanOrEqual(80);
      }
      const firstRow = first.find(line => line.includes("이상해씨 1")) ?? "";
      expect(firstRow).toMatch(/이상해씨 1\s+파이리 1\s+꼬부기 1\s+캐터피 1.*»/);
      expect(firstRow).not.toContain("아보");
      expect(first.find(line => /[▶❯]/.test(line))).toMatch(/이상해씨 2\s*[▶❯]파이리 2/);
      // Right along the row to its last cell turns the page: the last columns, « where the rows go back
      const last = stripAnsi(renderLook(look, grid(17), labels, 80)).split("\n");
      expect(last.find(line => line.includes("아보 1"))).toMatch(/«.*깨비참 1\s+아보 1/);
      expect(last.join("\n")).not.toContain("이상해씨");
      expect(last.find(line => /[▶❯]/.test(line))).toMatch(/깨비참 2\s*[▶❯]아보 2/);
      // Only the cursor is marked ▶
      expect(last.join("\n").match(/[▶❯]/g)).toHaveLength(1);
    });

    it(`${look} keeps every key in the help at 80 columns with its word, wrapping whole keys`, () => {
      const keys: [string, string][] = [
        ["↑↓←→", "이동"],
        ["Space", "선택"],
        ["Esc", "뒤로"],
        ["Enter", "시작"],
        ["/", "검색"],
        ["T", "모양"],
        ["Q", "끝내기"],
      ];
      const lines = stripAnsi(renderLook(look, { ...frame, footer: { kind: "keys", keys } }, labels, 80)).split("\n");
      // Too wide for one line, the help goes on to a second, a key never parted from its word
      const help = lines.slice(-2);
      for (const line of help) {
        expect(displayWidth(line)).toBeLessThanOrEqual(80);
        expect(line).not.toContain("…");
      }
      for (const [key, does] of keys) {
        expect(
          help.some(line => line.includes(` ${key}  ${does}`)),
          key,
        ).toBe(true);
      }
      expect(help[1]).toMatch(/^ Q {2}끝내기 *$/);
    });

    it(`${look} draws the longest names whole in a nine-column grid 150 columns wide, a blank after each`, () => {
      const longest = ["날개치는머리 4", "Poltchageist 4", "땅을기는날개 4", "Gouging Fire 4"];
      const options = [...longest, ...longest, "굽이치는물결 4"];
      const grid = { ...frame, options, groups: [{ count: 9, columns: 9 }], cursor: 1, details: [] };
      const text = stripAnsi(renderLook(look, grid, labels, 150));
      for (const option of options) {
        expect(text).toContain(option);
      }
      expect(text).not.toContain("…");
      expect(text).toMatch(/날개치는머리 4 +[▶❯]Poltchageist 4 /);
    });

    it(`${look} draws a group marked beside to the right of the one before it, row for row, with gaps blank`, () => {
      const grid = {
        ...frame,
        options: ["이상해씨 1", "파이리 1", "꼬부기 1", "캐터피 1", "랜덤", "", "시작"],
        groups: [
          { count: 4, columns: 2 },
          { count: 3, columns: 1, beside: true },
        ],
        cursor: 6,
        details: [],
      };
      for (const width of [80, 160]) {
        const lines = stripAnsi(renderLook(look, grid, labels, width)).split("\n");
        for (const line of lines) {
          expect(displayWidth(line)).toBeLessThanOrEqual(width);
        }
        expect(lines.find(line => line.includes("이상해씨 1"))).toMatch(/파이리 1\s+랜덤/);
        // The gap leaves the second row's side empty; Start sits beside nothing, under the grid's rows
        expect(lines.find(line => line.includes("꼬부기 1"))).toMatch(/캐터피 1\s*[│║]?\s*$/);
        expect(lines.find(line => line.includes("시작"))).toMatch(/[▶❯]시작/);
        expect(lines.findIndex(line => line.includes("시작"))).toBe(
          lines.findIndex(line => line.includes("꼬부기 1")) + 1,
        );
      }
    });

    it(`${look} draws only the shown rows of a scrolling list group, marking the rows above and below`, () => {
      const options = Array.from({ length: 30 }, (_, i) => `항목 ${i}`);
      const list = {
        ...frame,
        options,
        groups: [{ count: 30, columns: 1, shownRows: { first: 10, count: 5 } }],
        cursor: 12,
      };
      const text = stripAnsi(renderLook(look, list, labels, 80));
      for (let i = 10; i < 15; i++) {
        expect(text).toContain(`항목 ${i}`);
      }
      expect(text).not.toMatch(/항목 (9|15)\b/);
      expect(text.match(/…/g)?.length).toBeGreaterThanOrEqual(2);
    });

    it(`${look} draws a two-column group such as the command menu as two rows of two`, () => {
      const lines = stripAnsi(renderLook(look, { ...frame, groups: [{ count: 4, columns: 2 }] }, labels, 80)).split(
        "\n",
      );
      expect(lines.some(line => line.includes("싸운다") && line.includes("볼"))).toBe(true);
      expect(lines.some(line => line.includes("포켓몬") && line.includes("도망간다"))).toBe(true);
    });

    it(`${look} keeps a grid of short options together on a wide screen, each column under the one above`, () => {
      const lines = stripAnsi(renderLook(look, { ...frame, groups: [{ count: 4, columns: 2 }] }, labels, 160)).split(
        "\n",
      );
      const top = lines.find(line => line.includes("싸운다")) ?? "";
      const bottom = lines.find(line => line.includes("도망간다")) ?? "";
      const gap = displayWidth(top.slice(0, top.indexOf("볼"))) - displayWidth(top.slice(0, top.indexOf("싸운다")));
      expect(gap).toBeLessThan(20);
      expect(displayWidth(bottom.slice(0, bottom.indexOf("도망간다")))).toBe(
        displayWidth(top.slice(0, top.indexOf("볼"))),
      );
    });
  }

  /** A reward screen: a shop row, the rewards and the buttons, each three across, with a description */
  const rewards: Frame = {
    ...frame,
    options: [
      "상처약 ₽36",
      "PP에이드 ₽72",
      "기력의조각 ₽360",
      "분발",
      "슈퍼볼 5개",
      "스피드업",
      "갱신 ₽250",
      "",
      "파티 확인",
    ],
    groups: [
      { count: 3, columns: 3 },
      { count: 3, columns: 3 },
      { count: 3, columns: 3 },
    ],
    cursor: 3,
    details: ["포켓몬 1마리의 공격을 일시적으로 올려 줍니다. 이 설명은 길어서 좁은 칸에서는 여러 줄로 감깁니다."],
  };
  /** How far apart two options start on the line holding both */
  const apart = (lines: string[], left: string, right: string) => {
    const line = lines.find(text => text.includes(left) && text.includes(right)) ?? "";
    return displayWidth(line.slice(0, line.indexOf(right))) - displayWidth(line.slice(0, line.indexOf(left)));
  };

  for (const look of LOOKS) {
    it(`${look} keeps grids among other groups together on a wide screen, each column under the one above`, () => {
      const lines = stripAnsi(renderLook(look, rewards, labels, 160)).split("\n");
      expect(apart(lines, "상처약", "PP에이드")).toBeLessThan(30);
      // Columns stay level across the groups, as the game lines its rows up
      expect(apart(lines, "상처약", "PP에이드")).toBe(apart(lines, "분발", "슈퍼볼"));
      expect(apart(lines, "상처약", "기력의조각")).toBe(apart(lines, "갱신", "파티 확인"));
    });

    it(`${look} puts the details beside the options from 120 columns, and under them below that`, () => {
      const wide = stripAnsi(renderLook(look, rewards, labels, 120)).split("\n");
      expect(wide.some(line => line.includes("상처약") && line.includes("포켓몬 1마리의"))).toBe(true);
      for (const line of wide) {
        expect(displayWidth(line)).toBeLessThanOrEqual(120);
      }
      const narrow = stripAnsi(renderLook(look, rewards, labels, 80)).split("\n");
      expect(narrow.findIndex(line => line.includes("포켓몬 1마리의"))).toBeGreaterThan(
        narrow.findIndex(line => line.includes("파티 확인")),
      );
    });
  }

  for (const look of LOOKS) {
    it(`${look} draws a message still being typed in the message box, without ▼`, () => {
      const typing = { ...frame, options: [], details: [], prompt: "야생 구구는" };
      const text = stripAnsi(renderLook(look, typing, labels, 80));
      expect(text).toContain("야생 구구는");
      expect(text).not.toContain(labels.next);
    });
  }

  const COLOUR = new RegExp(`${"\u001b"}\\[[0-9;]*m`, "g");
  /** The colour code in force where `text` starts on the line that shows it */
  const styleAt = (drawn: string, text: string): string | undefined => {
    const line = drawn.split("\n").find(row => row.includes(text)) ?? "";
    return line.slice(0, line.indexOf(text)).match(COLOUR)?.at(-1);
  };

  it.each(LOOKS)("%s wraps a detail line of items at its separators, never ending a line on one", look => {
    const counts = { ...frame, details: ["사탕 수 ×0 · 잡은 포켓몬 0 · 부화시킨 알 0"] };
    const lines = stripAnsi(renderLook(look, counts, labels, 40)).split("\n");
    expect(lines.find(line => line.includes("사탕 수"))).toMatch(/사탕 수 ×0 · 잡은 포켓몬 0[ │║]*$/);
    expect(lines.find(line => line.includes("부화시킨"))).toMatch(/[ │║]부화시킨 알 0[ │║]*$/);
  });

  it("panels spaces a name plate in the message box's title as it spaces every other title", () => {
    const speaking = { ...frame, waiting: true, prompt: "포켓로그에 오신 것을 환영합니다!", nameplate: "튜토리얼" };
    const text = stripAnsi(renderLook("panels", speaking, labels, 80));
    expect(text).toMatch(/[├┌]─ 튜토리얼 ─/);
  });

  for (const look of LOOKS) {
    it(`${look} shows the name plate with the message`, () => {
      const speaking = { ...frame, waiting: true, prompt: "포켓로그에 오신 것을 환영합니다!", nameplate: "튜토리얼" };
      const text = stripAnsi(renderLook(look, speaking, labels, 80));
      expect(text).toContain("튜토리얼");
      expect(text).toContain("포켓로그에 오신 것을 환영합니다!");
    });

    it(`${look} dims everything but the message while a tutorial covers the screen`, () => {
      const tutorial = { ...frame, waiting: true, prompt: "포켓로그에 오신 것을 환영합니다!", dimmed: true };
      const drawn = renderLook(look, tutorial, labels, 80);
      for (const behind of ["구구", "19/22", "효과는 굉장했다!", "싸운다"]) {
        expect(styleAt(drawn, behind)).toBe("\u001b[2m");
      }
      expect(styleAt(drawn, "포켓로그에 오신")).not.toBe("\u001b[2m");
    });
  }

  it("panels draws a message with no options inside a Message box, not as a box title", () => {
    const typing = { ...frame, options: [], details: [], prompt: "야생 구구는" };
    const lines = stripAnsi(renderLook("panels", typing, labels, 80)).split("\n");
    expect(lines.some(line => line.includes(`─ ${labels.message} `))).toBe(true);
    expect(lines.some(line => line.startsWith("│ 야생 구구는"))).toBe(true);
  });

  it("panels titles the box Message, not the choices, while waiting for Enter", () => {
    const text = stripAnsi(
      renderLook("panels", { ...frame, waiting: true, prompt: "야생 구구는 쓰러졌다!" }, labels, 80),
    );
    expect(text).toContain(`─ ${labels.message} `);
    expect(text).not.toContain(`─ ${labels.actions} `);
  });

  it("panels closes every boxed line at the same column", () => {
    const boxed = stripAnsi(renderLook("panels", frame, labels, 70))
      .split("\n")
      .filter(line => /^[│┌├└]/.test(line));
    expect(boxed.length).toBeGreaterThan(5);
    for (const line of boxed) {
      expect(displayWidth(line)).toBe(70);
    }
  });

  it("classic puts a small menu right of the message box from 120 columns, as the game's command box", () => {
    const menu = { ...frame, details: [], groups: [{ count: 4, columns: 2 }] };
    const lines = stripAnsi(renderLook("classic", menu, labels, 120)).split("\n");
    expect(lines.some(line => /╗╔/.test(line))).toBe(true);
    expect(lines.some(line => line.includes("효과는 굉장했다!") && line.includes("포켓몬"))).toBe(true);
    for (const line of lines) {
      expect(displayWidth(line)).toBeLessThanOrEqual(120);
    }
    // Narrower, the boxes stack again
    expect(stripAnsi(renderLook("classic", menu, labels, 80))).not.toMatch(/╗╔/);
  });

  it("minimal lines a grid's choices up under the question, as its lists are", () => {
    const lines = stripAnsi(renderLook("minimal", { ...frame, groups: [{ count: 4, columns: 2 }] }, labels, 80)).split(
      "\n",
    );
    const indent = (text: string) => lines.find(line => line.includes(text))?.search(/\S/);
    // The highlighted cell's ▶ starts where the question does
    expect(indent("싸운다")).toBe(indent("이상해씨는 무엇을 할까?"));
  });

  for (const look of ["panels", "minimal"] as const) {
    it(`${look} puts the wave and money at the right end of the top line`, () => {
      const [top] = stripAnsi(renderLook(look, frame, labels, 100)).split("\n");
      expect(top.trimEnd().endsWith("₽1,240")).toBe(true);
      expect(displayWidth(top.trimEnd())).toBeGreaterThan(95);
    });
  }

  it("panels puts the log beside the battle from 120 columns, its divider meeting the borders above and below", () => {
    const boxed = stripAnsi(renderLook("panels", frame, labels, 120))
      .split("\n")
      .filter(line => /^[│┌├└]/.test(line));
    for (const line of boxed) {
      expect(displayWidth(line)).toBe(120);
    }
    const divider = (line: string) => displayWidth(line.slice(0, line.lastIndexOf("│", line.length - 2)));
    const top = boxed.find(line => line.includes("┬")) ?? "";
    // The battle's rows and the log's share the lines between the two borders
    const shared = boxed.slice(boxed.indexOf(top) + 1, boxed.indexOf(top) + 5).join("\n");
    for (const shown of ["구구", "이상해씨", "모래뿌리기", "효과는 굉장했다!"]) {
      expect(shared).toContain(shown);
    }
    const under = boxed[boxed.indexOf(top) + 1 + frame.field.length + 2] ?? "";
    expect(displayWidth(top.slice(0, top.indexOf("┬")))).toBe(divider(boxed[boxed.indexOf(top) + 1]));
    // ┼ where the options' divider from their details carries the line on down
    expect(displayWidth(under.slice(0, under.search(/[┴┼]/)))).toBe(divider(boxed[boxed.indexOf(top) + 1]));
  });

  for (const look of LOOKS) {
    it(`${look} says where it drew each option, so a click can be traced back to it`, () => {
      const grid: Frame = {
        ...frame,
        options: ["싸운다", "볼", "포켓몬", "도망간다", "테라", ""],
        groups: [
          { count: 4, columns: 2 },
          { count: 2, columns: 1, beside: true },
        ],
        cursor: 2,
      };
      const { text, hits } = renderLookWithHits(look, grid, labels, 80);
      expect(text).toBe(renderLook(look, grid, labels, 80));
      const lines = stripAnsi(text).split("\n");
      // Every option but the gap is found once, and the text at its place is its own
      expect(hits.map(hit => hit.index).sort()).toEqual([0, 1, 2, 3, 4]);
      for (const { index, row, from, to } of hits) {
        const shown = Array.from(lines[row]).reduce(
          (acc, char) => {
            const at = acc.width;
            acc.width += displayWidth(char);
            return at >= from && at < to ? { ...acc, text: acc.text + char } : acc;
          },
          { width: 0, text: "" },
        ).text;
        expect(shown).toContain(grid.options[index]);
      }
    });
  }

  /** The character drawn at a column of a line, counting wide characters as two columns */
  const charAt = (line: string, column: number): string | undefined => {
    let at = 0;
    for (const char of line) {
      if (at === column) {
        return char;
      }
      at += displayWidth(char);
    }
    return;
  };
  /** The columns of a boxed line's dividers: every vertical rule but the box's own edges */
  const dividers = (line: string): number[] => {
    const found: number[] = [];
    let at = 0;
    for (const char of line) {
      if (char === "│" && at > 0 && at < displayWidth(line) - 1) {
        found.push(at);
      }
      at += displayWidth(char);
    }
    return found;
  };
  /** Assert every divider inside a box meets a junction or another divider above and below it */
  const expectJoinedDividers = (drawn: string) => {
    const lines = stripAnsi(drawn).split("\n");
    lines.forEach((line, i) => {
      for (const column of dividers(line)) {
        expect(charAt(lines[i - 1] ?? "", column), `above line ${i}: ${line}`).toMatch(/[│┬┼╤]/);
        expect(charAt(lines[i + 1] ?? "", column), `below line ${i}: ${line}`).toMatch(/[│┴┼╧]/);
      }
    });
  };
  const describedReward: Frame = { ...rewards, nameplate: "No.059 저주", prompt: "포켓몬에게 저주를 가르침." };
  const dexPage: Frame = {
    ...frame,
    field: [],
    log: [],
    prompt: "종족값을 표시합니다.",
    options: ["종족값", "특성", "자력기", "알 기술"],
    cursor: 0,
    details: ["No. 0002 이상해풀", "풀 / 독"],
  };

  for (const look of ["panels", "classic"] as const) {
    it(`${look} joins every divider between the options and their details to the box's edges`, () => {
      for (const width of [120, 160]) {
        for (const shown of [rewards, describedReward, dexPage, frame]) {
          expectJoinedDividers(renderLook(look, shown, labels, width));
        }
      }
    });
  }

  for (const look of LOOKS) {
    it(`${look} shows the whole question when the details sit beside the options`, () => {
      for (const width of [120, 160]) {
        const text = stripAnsi(renderLook(look, dexPage, labels, width));
        expect(text).toContain("종족값을 표시합니다.");
        expect(text.split("\n").some(line => line.includes("특성") && line.includes("풀 / 독"))).toBe(true);
      }
    });

    it(`${look} keeps each name whole in a page of a nine-column grid at 80 columns, the grid in place as the party fills`, () => {
      const names = [
        "이상해씨 3",
        "파이리 3",
        "꼬부기 3",
        "치코리타 3",
        "브케인 3",
        "리아코 3",
        "나무지기 3",
        "아차모 4",
        "물짱이 3",
      ];
      const { prompt: _, ...noPrompt } = frame;
      const starters = (party: string[]): Frame => ({
        ...noPrompt,
        field: [],
        log: [],
        details: [],
        options: [...names, "랜덤", ...party, "시작"],
        groups: [
          { count: names.length, columns: 9 },
          { count: party.length + 2, columns: 1, beside: true },
        ],
        cursor: 1,
      });
      const empty = stripAnsi(renderLook(look, starters([]), labels, 80)).split("\n");
      const full = stripAnsi(renderLook(look, starters(["✓ 이상해씨 3", "✓ 나무지기 3"]), labels, 80)).split("\n");
      const row = (lines: string[]) => lines.find(line => line.includes("랜덤")) ?? "";
      for (const name of ["이상해씨 3", "파이리 3", "꼬부기 3", "치코리타 3"]) {
        expect(row(empty)).toContain(name);
      }
      expect(full.join("\n")).toContain("✓ 이상해씨 3");
      expect(row(full).slice(0, row(full).indexOf("랜덤"))).toBe(row(empty).slice(0, row(empty).indexOf("랜덤")));
    });

    it(`${look} keeps the details beside a nine-column grid at 160 columns, its names whole`, () => {
      const names = [
        "이상해씨 3",
        "파이리 3",
        "꼬부기 3",
        "치코리타 3",
        "브케인 3",
        "리아코 3",
        "나무지기 3",
        "아차모 4",
      ];
      const options = [...names, "개구마르 4", ...names.map(name => name.replace(/ \d/, " 5")), "불꽃숭이 3"];
      const { prompt: _, ...noPrompt } = frame;
      const starters: Frame = {
        ...noPrompt,
        field: [],
        log: [],
        options: [...options, "랜덤", "", "시작"],
        groups: [
          { count: options.length, columns: 9 },
          { count: 3, columns: 1, beside: true },
        ],
        cursor: 0,
        details: ["0001 이상해씨 ♂", "풀 / 독", "사탕 수 ×0 · 잡은 포켓몬 0 · 부화시킨 알 0", "특성: 심록"],
      };
      const lines = stripAnsi(renderLook(look, starters, labels, 160)).split("\n");
      expect(lines.find(line => line.includes("이상해씨 3"))).toMatch(/개구마르 4\s+랜덤.*0001 이상해씨 ♂/);
      expect(lines.some(line => line.includes("불꽃숭이 3") && line.includes("풀 / 독"))).toBe(true);
      expect(lines.join("\n")).not.toMatch(/[«»]/);
      // A cell's text never runs into the mark of the highlighted cell after it
      const onAchamo = stripAnsi(renderLook(look, { ...starters, cursor: 7 }, labels, 160)).split("\n");
      expect(onAchamo.find(line => line.includes("아차모 4"))).toMatch(
        /나무지기 3 +[▶❯]아차모 4\s+개구마르 4\s+랜덤.*0001/,
      );
    });

    it(`${look} keeps a long option of an encounter's grid whole beside the details at 120 columns`, () => {
      const choices: Frame = {
        ...frame,
        options: ["", "", "파티 확인", "포켓몬과 싸운다", "아이템을 훔친다 (비활성)", "", "떠난다", "", ""],
        groups: [{ count: 9, columns: 3 }],
        cursor: 3,
        details: [
          "도망치거나 맞서 싸우거나",
          "강한 포켓몬이 아이템을 지키고 있는 것 같습니다. 그냥 싸워볼 수도 있지만, 조금 강해보이네요.",
        ],
      };
      const lines = stripAnsi(renderLook(look, choices, labels, 120)).split("\n");
      expect(lines.find(line => line.includes("포켓몬과 싸운다"))).toMatch(/아이템을 훔친다 \(비활성\).*[│║]/);
    });

    it(`${look} puts one line of details under a taller column of options, not alone in a box beside them`, () => {
      const { cursor: _, ...noCursor } = frame;
      const items: Frame = {
        ...noCursor,
        options: ["승리! - 웨이브 50", "R 전당 보기", "행운: D", "모드: 데일리 런", "지도", "다투곰", "검은띠 1"],
        groups: [
          { count: 5, columns: 1 },
          { count: 2, columns: 1, beside: true },
        ],
        details: ["E 도구"],
      };
      const lines = stripAnsi(renderLook(look, items, labels, 160)).split("\n");
      expect(lines.find(line => line.includes("E 도구"))).not.toMatch(/웨이브|다투곰/);
      expect(lines.findIndex(line => line.includes("E 도구"))).toBeGreaterThan(
        lines.findIndex(line => line.includes("지도")),
      );
    });

    it(`${look} draws a list beside a list when both fit whole, and the second under the first when not`, () => {
      const { cursor: _, ...noCursor } = frame;
      const run: Frame = {
        ...noCursor,
        options: [
          "승리! - 웨이브 50",
          "모드: 데일리 런",
          "다투곰 · Lv100 - 명랑 · 특성: 방탄",
          "HP: 382 · 공격: 301 · 방어: 225 · 특공: 109↓ · 특방: 192 · 스피드: 138↑",
          "",
          "폭슬라이 · Lv100 - 온순 · 특성: 곡예",
        ],
        groups: [
          { count: 2, columns: 1 },
          { count: 4, columns: 1, beside: true },
        ],
        details: [],
      };
      const wide = stripAnsi(renderLook(look, run, labels, 120)).split("\n");
      expect(wide.find(line => line.includes("승리!"))).toContain("다투곰 · Lv100");
      expect(wide.some(line => line.includes("스피드: 138↑"))).toBe(true);
      const narrow = stripAnsi(renderLook(look, run, labels, 80)).split("\n");
      expect(narrow.find(line => line.includes("승리!"))).not.toContain("다투곰");
      expect(narrow.findIndex(line => line.includes("다투곰"))).toBeGreaterThan(
        narrow.findIndex(line => line.includes("모드: 데일리 런")),
      );
      expect(narrow.some(line => line.includes("스피드: 138↑"))).toBe(true);
    });
  }

  const party: Frame = {
    ...frame,
    options: ["이상해씨 Lv.5 ♂ 20/20", "파이리 Lv.5 ♂ 20/20", "꼬부기 Lv.5 ♀ 20/20", "그만둔다"],
    groups: [
      { count: 1, columns: 1 },
      { count: 3, columns: 1, beside: true },
    ],
    cursor: 0,
    details: ["풀 / 독", "특성: 심록"],
  };

  for (const look of LOOKS) {
    it(`${look} puts the details beside groups drawn side by side when they leave room, and under them when not`, () => {
      const wide = stripAnsi(renderLook(look, party, labels, 120)).split("\n");
      expect(wide.some(line => line.includes("이상해씨 Lv.5") && line.includes("풀 / 독"))).toBe(true);
      const narrow = stripAnsi(renderLook(look, party, labels, 80)).split("\n");
      expect(narrow.findIndex(line => line.includes("풀 / 독"))).toBeGreaterThan(
        narrow.findIndex(line => line.includes("그만둔다")),
      );
    });
  }

  for (const look of ["panels", "classic"] as const) {
    it(`${look} joins the divider beside groups drawn side by side to the box's edges`, () => {
      for (const width of [120, 160]) {
        expectJoinedDividers(renderLook(look, party, labels, width));
      }
    });
  }

  it("minimal sets a description under a name plate apart from the options, as a message, not a question", () => {
    const lines = stripAnsi(renderLook("minimal", describedReward, labels, 80)).split("\n");
    const description = lines.findIndex(line => line.includes("포켓몬에게 저주를 가르침."));
    expect(lines[description + 1].trim()).toBe("");
  });

  it("minimal marks the highlighted cell of a grid as it marks a list's, with ❯", () => {
    const text = stripAnsi(renderLook("minimal", { ...frame, groups: [{ count: 4, columns: 2 }] }, labels, 80));
    expect(text).toContain("❯싸운다");
    expect(text).not.toContain("▶");
  });

  it("classic keeps the message box one width whatever menu sits beside it, both boxes one height", () => {
    const commands = { ...frame, details: [], groups: [{ count: 4, columns: 2 }] };
    const { groups: _, ...list } = frame;
    const balls = { ...list, details: [], options: ["몬스터볼 ×5", "슈퍼볼 ×0", "하이퍼볼 ×0", "취소"] };
    const messageBox = (shown: Frame) =>
      stripAnsi(renderLook("classic", shown, labels, 120))
        .split("\n")
        .find(line => line.includes("╗╔"))
        ?.indexOf("╗");
    expect(messageBox(commands)).toBe(messageBox(balls));
    // Three message rows beside the command menu's two: both boxes close on one line, as the game draws them
    const lines = stripAnsi(
      renderLook("classic", { ...commands, log: ["가랏! 이상해씨!", "앗! 야생 구구가 튀어나왔다!"] }, labels, 120),
    ).split("\n");
    const top = lines.findIndex(line => line.includes("╗╔"));
    expect(lines[top + 4]).toMatch(/^╚═+╝╚═+╝$/);
    // And beside one message row, the menu's two rows set the height
    const short = stripAnsi(renderLook("classic", { ...commands, log: [] }, labels, 120)).split("\n");
    const shortTop = short.findIndex(line => line.includes("╗╔"));
    expect(short[shortTop + 3]).toMatch(/^╚═+╝╚═+╝$/);
  });

  it("classic draws no empty message box beside a menu when there is no message", () => {
    const { prompt: _, groups: __, ...menuOnly } = frame;
    const menu = { ...menuOnly, field: [], log: [], details: [] };
    const text = stripAnsi(renderLook("classic", menu, labels, 120));
    expect(text).toContain("포켓몬");
    expect(text).not.toMatch(/╗╔/);
    expect(text.match(/╔/g)).toHaveLength(1);
  });

  it("clears after a line only when it is narrower than the terminal, so a right border at the last column stays", () => {
    const drawn = onScreen(["┌────┐", "│abcd│", "short", "└────┘"].join("\n"), 6);
    const start = "\u001b[?2026h\u001b[H";
    expect(drawn.startsWith(start)).toBe(true);
    const rows = drawn.slice(start.length).split("\n");
    expect(rows.slice(0, 2)).toEqual(["┌────┐", "│abcd│"]);
    expect(rows[2]).toBe("short\u001b[K");
    // The rows under the frame are cleared, and the frame shown at once
    expect(rows[3]).toBe("└────┘\u001b[J\u001b[?2026l");
    // Colour codes take no columns
    expect(onScreen("\u001b[1mabcd\u001b[0m", 4)).not.toContain("\u001b[K");
  });

  it("panels keeps the battle/log divider in one place as statuses come, items pile up and Pokémon faint", () => {
    const battle: Frame = {
      ...frame,
      statusWidth: 4,
      field: [
        { foe: true, name: "구구", level: 3, hp: 6, maxHp: 14, types: ["노말", "비행"] },
        { foe: false, name: "이상해씨", level: 6, hp: 19, maxHp: 22, exp: 0.4, types: ["풀", "독"] },
      ],
      sideItems: { foe: [], you: ["크리티컬커터"] },
    };
    const poisoned = {
      ...battle,
      field: [
        battle.field[0],
        { ...battle.field[1], status: "독", stages: ["공격 -2", "방어 +1", "특공 +2", "특방 -1"] },
      ],
    };
    const piledUp = {
      ...battle,
      field: [{ ...battle.field[0], items: ["먹다남은음식", "자석", "기합의띠", "은빛가루", "숯", "신비의물방울"] }],
      sideItems: { foe: [], you: ["크리티컬커터", "부적금화", "경험치부적", "행운의알", "만능우산", "기합의띠"] },
    };
    for (const width of [120, 160]) {
      const divider = (shown: Frame) => {
        const lines = stripAnsi(renderLook("panels", shown, labels, width)).split("\n");
        const top = lines.find(line => line.includes("┬")) ?? "";
        for (const line of lines) {
          expect(displayWidth(line)).toBeLessThanOrEqual(width);
        }
        return displayWidth(top.slice(0, top.indexOf("┬")));
      };
      const at = divider(battle);
      expect(at).toBeGreaterThan(0);
      expect(divider(poisoned)).toBe(at);
      expect(divider(piledUp)).toBe(at);
    }
  });

  for (const look of LOOKS) {
    it(`${look} draws a side's items under its Pokémon after the side's name, not as a Pokémon of their own`, () => {
      const battle = { ...frame, sideItems: { foe: [], you: ["크리티컬커터"] } };
      const lines = stripAnsi(renderLook(look, battle, labels, 120)).split("\n");
      const itemLine = lines.find(line => line.includes("크리티컬커터")) ?? "";
      expect(itemLine).toMatch(/나: 크리티컬커터/);
      expect(lines.findIndex(line => line.includes("크리티컬커터"))).toBeGreaterThan(
        lines.findIndex(line => line.includes("이상해씨")),
      );
    });
  }

  for (const look of LOOKS) {
    it(`${look} starts a side's items where its Pokémon's line starts while none of its Pokémon is out`, () => {
      const battle = { ...frame, sideItems: { foe: [], you: ["지도"] } };
      const ownLine = stripAnsi(renderLook(look, battle, labels, 160))
        .split("\n")
        .find(line => line.includes("이상해씨"));
      const ownStart = (ownLine ?? "").indexOf(look === "classic" ? "이상해씨" : "나");
      const beforeSendOut = { ...battle, field: battle.field.filter(row => row.foe) };
      const itemLine = stripAnsi(renderLook(look, beforeSendOut, labels, 160))
        .split("\n")
        .find(line => line.includes("나: 지도"));
      expect(itemLine?.indexOf("나: 지도")).toBe(ownStart);
    });
  }

  it("classic lines the foes' info boxes up at one left edge", () => {
    const doubles: Frame = {
      ...frame,
      field: [
        { foe: true, name: "쌔비냥", gender: "♀", level: 3, hp: 9, maxHp: 9, types: ["악"] },
        { foe: true, name: "쌔비냥", gender: "♂", level: 12, hp: 8, maxHp: 8, types: ["악"], status: "마비" },
        frame.field[1],
      ],
    };
    const lines = stripAnsi(renderLook("classic", doubles, labels, 160)).split("\n");
    const starts = lines.filter(line => line.includes("쌔비냥")).map(line => line.search(/\S/));
    expect(starts).toHaveLength(2);
    expect(starts[0]).toBe(starts[1]);
  });

  it("panels fills the log beside the battle with whole messages, never the tail of a cut one", () => {
    const long = "야생 콘팡은 이상해씨의 정체를 꿰뚫어 보았다! ".repeat(3).trim();
    const log = [long, "이상해씨의 몸통박치기!", "효과는 굉장했다!", "야생 콘팡은 쓰러졌다!"];
    const lines = stripAnsi(renderLook("panels", { ...frame, log }, labels, 120)).split("\n");
    // The battle section's rows read "│ field │ log │"
    const end = lines.findIndex(line => line.startsWith("├"));
    const shown = lines
      .slice(1, end)
      .map(line => line.split("│")[2]?.trim())
      .filter(Boolean);
    // The newest message is shown, and the first line shown starts a message rather than ending a cut one
    expect(shown.at(-1)).toContain("쓰러졌다!");
    expect(log.some(message => message.startsWith(shown[0]))).toBe(true);
  });

  it("panels marks the highlighted list row right before its text, as a grid marks its cell", () => {
    const list = { ...frame, options: ["몸통박치기", "울음소리"], cursor: 0 };
    const text = stripAnsi(renderLook("panels", list, labels, 80));
    expect(text).toMatch(/▶몸통박치기/);
    // The text stays where it sits when not highlighted
    expect(
      text
        .split("\n")
        .find(line => line.includes("▶몸통박치기"))
        ?.indexOf("몸통박치기"),
    ).toBe(
      text
        .split("\n")
        .find(line => line.includes("울음소리"))
        ?.indexOf("울음소리"),
    );
  });
});
