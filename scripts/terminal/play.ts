/*
 * Prototype: play PokéRogue in the terminal using only `UI#getScreenText`.
 *
 * Run from the repository root with:
 *   VITE_BYPASS_LOGIN=1 npx vite-node --config scripts/terminal/vite.config.ts scripts/terminal/play.ts
 *
 * Keys: arrows or WASD move the cursor, Enter/Z/Space confirms, Backspace/X/Esc goes back, Q quits; a mouse click moves
 * the cursor to an option, and a second click on it selects it.
 * The letter keys also work while a Korean input method is on.
 * Set POKEROGUE_TERM_LANG to a game language code (e.g. `ko`); it defaults to the language of `LANG`, else English.
 * Set POKEROGUE_TERM_INPUT to a file of keys to play without a terminal (one key per line).
 * The game's browser storage (settings and saves) is kept in `~/.pokerogue-term/local-storage.json`.
 *
 * shortcut: the game is booted with the test harness's stand-ins for Phaser's renderer (`GameWrapper` and its mocks);
 * a client that ships needs those stand-ins moved out of `test/`.
 */

import { errorLog, wantedLanguage } from "./browser-env";
import { startLoading, stopLoading } from "./loading";
// The same start-up imports as the game's entry point (`src/main.ts`), in the same order
import "#app/polyfills";
import "#init/init-manifest";
import "#app/i18n";

import { BattleScene } from "#app/battle-scene";
import { settings } from "#app/global-settings-manager";
import { Button } from "#enums/buttons";
import { UiMode } from "#enums/ui-mode";
import { initializeGame } from "#init/init";
import { SUPPORTED_LANGUAGE_ENTRIES } from "#system/supported-languages";
import { GameWrapper } from "#test/framework/game-wrapper";
import { MockClock } from "#test/mocks/mock-clock";
import { MockContainer } from "#test/mocks/mocks-container/mock-container";
import { MockGraphics } from "#test/mocks/mocks-container/mock-graphics";
import { MockImage } from "#test/mocks/mocks-container/mock-image";
import { MockRectangle } from "#test/mocks/mocks-container/mock-rectangle";
import { MockSprite } from "#test/mocks/mocks-container/mock-sprite";
import { MockText } from "#test/mocks/mocks-container/mock-text";
import { MockTexture } from "#test/mocks/mocks-container/mock-texture";
import { AwaitableUiHandler } from "#ui/awaitable-ui-handler";
import { UI } from "#ui/ui";
import fs from "node:fs";
import { dirname, join } from "node:path";
import i18next from "i18next";
import Phaser from "phaser";
import BBCodeText from "phaser4-rex-plugins/plugins/bbcodetext";
import { describeEffects, describeField, describeSideItems } from "./field";
import { arrowsByPosition, arrowToward, findOption, groupAround, keysFor } from "./find-option";
import { type Frame, LOOKS, type LookName, type OptionHit, renderLook, renderLookWithHits, stripAnsi } from "./looks";
import { addMissingSetters, measureFramelessSprites } from "./stand-ins";
import { createTimedTweens } from "./timed-tweens";

// Taken before the stand-in text objects replace them with loggers
const realShowText = UI.prototype.showText;
const realShowDialogue = UI.prototype.showDialogue;

const KEYS: Record<string, Button | "quit" | "info" | "menu"> = {
  "\u001b[A": Button.UP,
  "\u001b[B": Button.DOWN,
  "\u001b[D": Button.LEFT,
  "\u001b[C": Button.RIGHT,
  w: Button.UP,
  s: Button.DOWN,
  a: Button.LEFT,
  d: Button.RIGHT,
  "\r": Button.ACTION,
  z: Button.ACTION,
  " ": Button.ACTION,
  "\u007f": Button.CANCEL,
  x: Button.CANCEL,
  "\u001b": Button.CANCEL,
  q: "quit",
  "\u0003": "quit",
  // The game's other keyboard buttons, on the game's own keys (Esc goes back here, so the menu is M only)
  m: "menu",
  r: Button.CYCLE_SHINY,
  f: Button.CYCLE_FORM,
  g: Button.CYCLE_GENDER,
  e: Button.CYCLE_ABILITY,
  n: Button.CYCLE_NATURE,
  v: Button.CYCLE_TERA,
  // The game's stats key (C or Shift), held to show more (a TM's compatible Pokémon, the field's stats); a terminal
  // sends no key release, so here one press shows it and the next hides it
  c: "info",
};
// The same keys typed with a Korean (2-set) input method on
for (const [hangul, latin] of [
  ["ㅈ", "w"],
  ["ㄴ", "s"],
  ["ㅁ", "a"],
  ["ㅇ", "d"],
  ["ㅋ", "z"],
  ["ㅌ", "x"],
  ["ㅂ", "q"],
  ["ㅡ", "m"],
  ["ㄱ", "r"],
  ["ㄹ", "f"],
  ["ㅎ", "g"],
  ["ㄷ", "e"],
  ["ㅜ", "n"],
  ["ㅍ", "v"],
  ["ㅊ", "c"],
]) {
  KEYS[hangul] = KEYS[latin];
}

/** Text the client draws itself, around what the game describes */
const LABELS = {
  en: {
    title: "PokéRogue",
    battle: "Battle",
    log: "Log",
    actions: "Choose",
    message: "Message",
    continueKeys: [
      ["Space", "continue"],
      ["Q", "quit"],
    ] as [string, string][],
    you: "You",
    foe: "Foe",
    moves: "Moves",
    next: "▼ Space",
    noText: (mode: string) => `(${mode} has no text yet)`,
    keys: [
      ["↑↓←→", "move"],
      ["Space", "select"],
      ["Esc", "back"],
      ["/", "search"],
      ["T", "look"],
      ["Q", "quit"],
    ] as [string, string][],
    search: "Search",
    searchKeys: [
      ["Enter", "next match"],
      ["Esc", "stop"],
    ] as [string, string][],
    notFound: (query: string) => `No match for "${query}"`,
    crashed: (message: string, logPath: string) => `The game stopped: ${message}\nDetails: ${logPath}`,
    chooseLook: "Pick how the screen looks (T switches it later)",
    looks: {
      panels: "Panels — bordered sections for the battle, the log and the choices",
      minimal: "Minimal — no borders, only colour, weight and dimming",
      classic: "Classic — the field on top, message and command boxes below, like the game",
    } satisfies Record<LookName, string>,
    loadingData: "Preparing the game data",
    loadingScreen: "Building the screens",
    menu: "menu",
  },
  ko: {
    title: "포켓로그",
    battle: "전투",
    log: "기록",
    actions: "고르기",
    message: "메시지",
    continueKeys: [
      ["Space", "계속"],
      ["Q", "끝내기"],
    ] as [string, string][],
    you: "나",
    foe: "상대",
    moves: "기술",
    next: "▼ Space",
    noText: (mode: string) => `(${mode} 화면은 아직 글자로 볼 수 없어요)`,
    keys: [
      ["↑↓←→", "이동"],
      ["Space", "선택"],
      ["Esc", "뒤로"],
      ["/", "검색"],
      ["T", "모양"],
      ["Q", "끝내기"],
    ] as [string, string][],
    search: "검색",
    searchKeys: [
      ["Enter", "다음 결과"],
      ["Esc", "그만"],
    ] as [string, string][],
    notFound: (query: string) => `"${query}"에 맞는 항목이 없어요`,
    crashed: (message: string, logPath: string) => `게임이 멈췄어요: ${message}\n자세한 기록: ${logPath}`,
    chooseLook: "화면 모양을 골라 주세요 (나중에 T 키로 바꿀 수 있어요)",
    looks: {
      panels: "칸 나누기형 — 전투·기록·고르기를 테두리 칸으로 나눠요",
      minimal: "강조형 — 테두리 없이 색과 굵기로만 나눠요",
      classic: "게임 상자형 — 원작처럼 위에 포켓몬, 아래에 메시지·명령 상자",
    } satisfies Record<LookName, string>,
    loadingData: "게임 데이터를 준비하는 중",
    loadingScreen: "화면을 만드는 중",
    menu: "메뉴",
  },
};

/** Name the script keys used by `POKEROGUE_TERM_INPUT` files, which cannot hold raw control characters */
const SCRIPT_KEYS: Record<string, string> = {
  up: "\u001b[A",
  down: "\u001b[B",
  left: "\u001b[D",
  right: "\u001b[C",
  enter: "\r",
  space: " ",
  back: "\u001b",
};

/** @returns The game language to play in: `POKEROGUE_TERM_LANG`, else the language part of `LANG`, else English */
function pickLanguage(): string {
  return wantedLanguage in SUPPORTED_LANGUAGE_ENTRIES ? wantedLanguage : "en";
}

function cleanMessage(text: string): string {
  return text
    .replace(/@\w\{.*?\}/g, "")
    .replace(/\s*\n\s*/g, " ")
    .replace(/\$/g, " ")
    .trim();
}

const language = pickLanguage();
await i18next.changeLanguage(language);
const labels = language === "ko" ? LABELS.ko : LABELS.en;

// Play on the terminal's alternate screen with the cursor hidden, and give the screen back however the game ends
const restoreTerminal = () => {
  if (process.stdout.isTTY) {
    // Stop reporting mouse clicks, show the cursor and leave the alternate screen
    process.stdout.write("\u001b[?1006l\u001b[?1000l\u001b[?25h\u001b[?1049l");
  }
  if (process.stdin.isTTY) {
    process.stdin.setRawMode(false);
  }
};
// 160 columns fit the starter grid's nine cells and the party column beside it with the longest names (12 columns) uncut.
// POKEROGUE_TERM_COLUMNS sets the width where the terminal gives none (output written to a file)
const screenWidth = () => Math.min(process.stdout.columns || Number(process.env.POKEROGUE_TERM_COLUMNS) || 80, 160);
/** Whether output written to a file keeps its colours (POKEROGUE_TERM_ANSI=1), to see a run's frames as drawn */
const fileColours = process.env.POKEROGUE_TERM_ANSI === "1";

// The look: POKEROGUE_TERM_LOOK, else the one picked before, else asked for on a terminal (panels otherwise)
const configPath = join(dirname(errorLog), "config.json");
const readConfig = (): { look?: unknown } => {
  try {
    return JSON.parse(fs.readFileSync(configPath, "utf8"));
  } catch {
    return {};
  }
};
const saveLook = (picked: LookName) => fs.writeFileSync(configPath, JSON.stringify({ ...readConfig(), look: picked }));
const isLook = (value: unknown): value is LookName => LOOKS.includes(value as LookName);
const lookFromEnv = process.env.POKEROGUE_TERM_LOOK;
const savedLook = readConfig().look;
let look: LookName = isLook(lookFromEnv) ? lookFromEnv : isLook(savedLook) ? savedLook : "panels";
if (
  process.stdin.isTTY
  && process.stdout.isTTY
  && !process.env.POKEROGUE_TERM_INPUT
  && !isLook(lookFromEnv)
  && !isLook(savedLook)
) {
  stopLoading();
  look = await chooseLook();
  saveLook(look);
}
startLoading(labels.loadingData);

/** Ask which look to play in, showing a sample screen in the highlighted look */
async function chooseLook(): Promise<LookName> {
  const sample: Frame =
    language === "ko"
      ? {
          status: ["웨이브 3", "₽1,240"],
          field: [
            { foe: true, name: "구구", level: 3, hp: 6, maxHp: 14 },
            { foe: false, name: "이상해씨", level: 6, hp: 19, maxHp: 22 },
          ],
          log: ["야생 구구의 모래뿌리기!", "이상해씨의 덩굴채찍! 효과는 굉장했다!"],
          prompt: "이상해씨는 무엇을 할까?",
          options: ["싸운다", "볼", "포켓몬", "도망간다"],
          cursor: 0,
          groups: [{ count: 4, columns: 2 }],
          details: [],
          waiting: false,
          footer: { kind: "keys", keys: labels.keys },
        }
      : {
          status: ["Wave 3", "₽1,240"],
          field: [
            { foe: true, name: "Pidgey", level: 3, hp: 6, maxHp: 14 },
            { foe: false, name: "Bulbasaur", level: 6, hp: 19, maxHp: 22 },
          ],
          log: ["The wild Pidgey used Sand Attack!", "Bulbasaur used Vine Whip! It's super effective!"],
          prompt: "What will Bulbasaur do?",
          options: ["Fight", "Ball", "Pokémon", "Run"],
          cursor: 0,
          groups: [{ count: 4, columns: 2 }],
          details: [],
          waiting: false,
          footer: { kind: "keys", keys: labels.keys },
        };
  let picked = 0;
  const drawChooser = () => {
    const choices = LOOKS.map((name, i) =>
      i === picked ? `\u001b[1;97;44m ▶ ${labels.looks[name]} \u001b[0m` : `   ${labels.looks[name]}`,
    );
    const preview = renderLook(LOOKS[picked], sample, labels, screenWidth());
    process.stdout.write(
      `\u001b[2J\u001b[H\u001b[1m${labels.chooseLook}\u001b[0m\n\n${choices.join("\n")}\n\n${preview}\n`,
    );
  };
  drawChooser();
  process.stdin.setRawMode(true);
  return new Promise(resolve => {
    const onKey = (data: Buffer) => {
      const action = KEYS[data.toString()];
      if (action === Button.UP || action === Button.DOWN) {
        picked = (picked + (action === Button.DOWN ? 1 : LOOKS.length - 1)) % LOOKS.length;
        drawChooser();
      } else if (action === Button.ACTION) {
        process.stdin.off("data", onKey);
        resolve(LOOKS[picked]);
      } else if (action === "quit") {
        restoreTerminal();
        process.exit(0);
      }
    };
    process.stdin.on("data", onKey);
  });
}

await initializeGame();
// Animations are never seen here, and some (stat changes) need renderer features the stand-ins lack
settings.update("display", "enableMoveAnimations", false);
const { audioManager } = await import("#app/global-audio-manager");
audioManager.playBgm = () => null;
audioManager.replaceBgmUntilEnd = () => null!;
// The same stubs the test harness sets up for a scene that never renders
BBCodeText.prototype.destroy = () => null;
BBCodeText.prototype.resize = () => null as any;
Phaser.GameObjects.Image = MockImage as any;
// The game's tweens reach setters the tests never do (every stand-in class derives from one of these)
addMissingSetters(MockContainer, MockGraphics, MockRectangle, MockSprite, MockText, MockTexture);
measureFramelessSprites(Phaser.GameObjects.Sprite);

/** Whether a tutorial is running: the game dims the screen behind it with an overlay */
const tutorialShowing = (on: UI): boolean =>
  on.handlers.some(handler => handler instanceof AwaitableUiHandler && handler.tutorialActive);

/** The battle log: what happened, without the tutorials and dialogue shown in between */
const log: string[] = [];
// Keep the real message functions (the stand-in text objects replace them with loggers), and record each message
// as it is shown during a battle; dialogue (a speaker's lines, tutorials) is never recorded, nor the reward screen's
// description of the highlighted item, which it shows in the message box as the cursor moves. Outside a battle (the
// title's menus, the starter screen) a message is a screen's question or hint, shown with it, not a happening to log
const logged = <F extends (text: string, ...rest: any[]) => void>(fn: F) =>
  function (this: UI, text: string, ...rest: any[]) {
    const message = cleanMessage(text);
    // A message with `$` page breaks comes back here once per page; log the pages, not the whole
    if (
      message
      && !text.includes("$")
      && log.at(-1) !== message
      && !tutorialShowing(this)
      && this.mode !== UiMode.MODIFIER_SELECT
      && scene.currentBattle
    ) {
      log.push(message);
    }
    return fn.call(this, text, ...rest);
  };
for (const [name, fn] of [
  ["showText", logged(realShowText)],
  ["showDialogue", realShowDialogue],
] as const) {
  Object.defineProperty(UI.prototype, name, { get: () => fn, set: () => {}, configurable: true });
}

// The test harness runs every timer after 1 ms and ends every tween at once. The client plays at the game's own pace:
// timers wait their real delay on the wall clock, and tweens take their delay and duration
const clockUpdate = Phaser.Time.Clock.prototype.update;
const lastTick = new WeakMap<Phaser.Time.Clock, number>();
MockClock.prototype.addEvent = Phaser.Time.Clock.prototype.addEvent;
MockClock.prototype.update = function (this: MockClock) {
  const now = performance.now();
  clockUpdate.call(this, now, now - (lastTick.get(this) ?? now));
  lastTick.set(this, now);
};
const tweens = createTimedTweens(() => performance.now());
setInterval(() => tweens.update(), 10);

const wrapper = new GameWrapper(new Phaser.Game({ type: Phaser.HEADLESS }), false);
const scene = new BattleScene();
// Set before the harness puts its own stand-in there, so the game's speed setting wraps this one
Object.defineProperty(scene, "tweens", { get: () => tweens, set: () => {}, configurable: true });
// Builds the scene and starts the game at its first phase (login, skipped by VITE_BYPASS_LOGIN, then the title)
startLoading(labels.loadingScreen);
await wrapper.setScene(scene);
const ui = scene.ui;

/** The screens where the game's menu key opens the game menu over them, and the menu, which it closes */
const MENU_MODES = [UiMode.TITLE, UiMode.COMMAND, UiMode.MODIFIER_SELECT, UiMode.MYSTERY_ENCOUNTER, UiMode.MENU];

/**
 * The key help for the current screen: the keys that do something there. The starter screen adds Enter, which starts
 * the run, and the screens the game menu opens over add M
 */
const screenKeys = (): [string, string][] => {
  const [move, select, back, ...rest] = labels.keys;
  const extra: [string, string][] = [
    ...(ui.mode === UiMode.STARTER_SELECT ? [["Enter", i18next.t("common:start")] as [string, string]] : []),
    ...(MENU_MODES.includes(ui.mode) && !scene.disableMenu ? [["M", labels.menu] as [string, string]] : []),
  ];
  return keysFor([move, select, back, ...extra, ...rest], screenText(), {
    arrows: "↑↓←→",
    back: "Esc",
    search: "/",
    select: ["Space", "Enter"],
  });
};

/** Gather what the screen shows right now, before any look is applied */
/**
 * Whether the game waits for a key to continue a message. It does only while the message box still has
 * something to run on that key: its `awaitingActionInput` flag alone stays set after the key has been used.
 */
const waitsToContinue = (): boolean => {
  const messageHandler = ui.getCurrentMessageHandler();
  // A tutorial page waits on `onActionInput` alone: going to its next page clears `awaitingActionInput` after the
  // next page has set it (`AwaitableUiHandler#processTutorialInput`)
  return (
    ui.getHandler() === messageHandler
    && (!!messageHandler["awaitingActionInput"] || messageHandler.tutorialActive)
    && !!messageHandler["onActionInput"]
  );
};

/**
 * What the screen shows: the active screen's description, or the battle message box's text while the screen
 * describes nothing (the title stays the mode while the first wave's opening lines are typed)
 */
const screenText = () => {
  const box = ui.getMessageHandler().getScreenText();
  return ui.getScreenText() ?? (box?.message ? box : undefined);
};

const buildFrame = (): Frame => {
  const battle = scene.currentBattle;
  const screen = screenText();
  const message = screen ? screen.message : labels.noText(UiMode[ui.mode]);
  const waiting = waitsToContinue();
  // The message box's text is drawn in the message box, typed as far as the game has typed it, and joins the log
  // once a newer message replaces it
  const moveToPrompt = message !== undefined && message === log.at(-1);
  return {
    status: battle ? [`${i18next.t("menu:wave")} ${battle.waveIndex}`, `₽${scene.money.toLocaleString()}`] : [],
    field: describeField(scene),
    ...(battle ? { effects: describeEffects(scene), sideItems: describeSideItems(scene) } : {}),
    log: moveToPrompt ? log.slice(-7, -1) : log.slice(-6),
    ...(message ? { prompt: screen?.typed ?? message } : {}),
    options: screen?.options ?? [],
    ...(screen?.cursor === undefined ? {} : { cursor: screen.cursor }),
    ...(screen?.groups ? { groups: screen.groups } : {}),
    details: screen?.details ?? [],
    waiting,
    ...(screen?.nameplate ? { nameplate: screen.nameplate } : {}),
    ...(tutorialShowing(ui) ? { dimmed: true } : {}),
    footer:
      search === undefined
        ? notice
          ? { kind: "notice", text: notice }
          : { kind: "keys", keys: waiting ? labels.continueKeys : screenKeys() }
        : { kind: "search", label: labels.search, query: search, keys: labels.searchKeys },
  };
};

/** The screen as plain text, without colour: for output written to a file, and what input scripts wait for */
const render = (): string => stripAnsi(renderLook(look, buildFrame(), labels, screenWidth()));

/** What the player has typed after `/`, or `undefined` when not searching */
let search: string | undefined;
/** A one-off line shown in place of the key help until the next key */
let notice: string | undefined;

const ARROWS = { up: Button.UP, down: Button.DOWN, left: Button.LEFT, right: Button.RIGHT };
const MOUSE = new RegExp(`${"\u001b"}\\[<(\\d+);(\\d+);(\\d+)([Mm])`, "g");

/** Where each option was drawn in the last frame on screen, for mouse clicks */
let shownHits: OptionHit[] = [];

/**
 * Move the cursor to an option by pressing the game's arrows. Inside one group its rows and columns say the way;
 * toward another group the drawing does, which follows the game's own layout. An arrow that only takes the cursor
 * further away inside its group (a list wrapping round) is not tried again there. Stops when no arrow moves it.
 */
const moveTo = (target: number): void => {
  const avoid = new Set<string>();
  let lastGroup = -1;
  const placeOf = (index: number) => {
    const found = renderLookWithHits(look, buildFrame(), labels, screenWidth()).hits.find(hit => hit.index === index);
    return found && { row: found.row, col: (found.from + found.to) / 2 };
  };
  const distance = (a: { row: number; col: number }, b: { row: number; col: number }) =>
    Math.abs(a.row - b.row) + Math.abs(a.col - b.col) / 4;
  for (let presses = 0; presses < 60; presses++) {
    const screen = ui.getScreenText();
    const from = screen?.cursor;
    if (from === undefined || from === target) {
      return;
    }
    const total = screen?.options?.length ?? 0;
    const group = groupAround(screen?.groups, total, from).start;
    if (group !== lastGroup) {
      avoid.clear();
      lastGroup = group;
    }
    const inGroup = arrowToward(screen?.groups, total, from, target);
    const [start, end] = inGroup ? [] : [placeOf(from), placeOf(target)];
    const arrows = inGroup
      ? [inGroup]
      : start && end
        ? arrowsByPosition(start, end).filter(arrow => !avoid.has(arrow))
        : [];
    const moved = arrows.some(arrow => {
      ui.processInput(ARROWS[arrow]);
      const now = ui.getScreenText();
      if (now?.cursor === undefined || now.cursor === from) {
        return false;
      }
      const [here, there] = [placeOf(now.cursor), placeOf(target)];
      const stayed = groupAround(now.groups, now.options?.length ?? 0, now.cursor).start === group;
      if (start && end && here && there && stayed && distance(here, there) >= distance(start, end)) {
        avoid.add(arrow);
      }
      return true;
    });
    if (!moved) {
      return;
    }
  }
};

/**
 * A mouse click at a place on screen: while a message waits, it continues; on an option, the first click moves
 * the cursor there and a click on the highlighted option selects it, like Space
 */
const click = (row: number, col: number): void => {
  notice = undefined;
  search = undefined;
  if (waitsToContinue()) {
    ui.processInput(Button.ACTION);
    return;
  }
  const clicked = shownHits.find(hit => hit.row === row && col >= hit.from && col < hit.to);
  if (clicked === undefined) {
    return;
  }
  if (ui.getScreenText()?.cursor === clicked.index) {
    press(" ");
  } else {
    moveTo(clicked.index);
  }
};

/** Handle a key while searching: type, erase, Enter to jump to the next match, Esc to stop */
const typeSearch = (key: string, query: string): void => {
  if (key === "\r") {
    search = undefined;
    // Only the cursor's own group is searched: arrows lead around inside a group the way it is drawn
    const screen = ui.getScreenText();
    const options = screen?.options ?? [];
    const cursor = screen?.cursor ?? -1;
    const { start, count } = groupAround(screen?.groups, options.length, cursor);
    const match = findOption(options.slice(start, start + count), query, cursor - start);
    if (match === undefined) {
      notice = labels.notFound(query);
    } else {
      moveTo(start + match);
    }
  } else if (key === "\u001b") {
    search = undefined;
  } else if (key === "\u007f") {
    search = query.slice(0, -1);
  } else if (key.charCodeAt(0) >= 0x20) {
    // Anything but a control key (arrows and the like start with ESC) is typed into the search
    search = query + key;
  }
};

const press = (key: string): boolean => {
  notice = undefined;
  if (search !== undefined) {
    // An input method can send its last syllable and Enter together ("이\r"), so take typed input a character
    // at a time; escape sequences (arrows) stay whole
    for (const char of key.startsWith("\u001b") ? [key] : Array.from(key)) {
      if (search !== undefined) {
        typeSearch(char, search);
      }
    }
    return true;
  }
  if (key === "/") {
    search = "";
    return true;
  }
  // T (ㅅ with a Korean input method) switches to the next look and remembers it
  if (key === "t" || key === "T" || key === "ㅅ") {
    look = LOOKS[(LOOKS.indexOf(look) + 1) % LOOKS.length];
    saveLook(look);
    return true;
  }
  const action = KEYS[key];
  if (action === "quit") {
    return false;
  }
  // Enter starts the run from the starter screen, as in the game (Space and Z select there);
  // while a message there waits, Enter continues it like everywhere else
  if (key === "\r" && ui.mode === UiMode.STARTER_SELECT && !waitsToContinue()) {
    ui.processInput(Button.SUBMIT);
    return true;
  }
  // The game menu opens through the game's own menu button, which knows the screens it opens over (and closes it)
  if (action === "menu") {
    scene.uiInputs.buttonMenu();
    return true;
  }
  if (action === "info") {
    // On the starter screen and the Pokédex the key goes to the filters, once per press, and has nothing to let go of
    if (FILTER_MODES.includes(ui.mode)) {
      scene.uiInputs.buttonGoToFilter(Button.STATS);
      return true;
    }
    infoShown = !infoShown;
    // Pressed, as the game's key-down does; released
    if (infoShown) {
      scene.uiInputs.buttonGoToFilter(Button.STATS);
    } else {
      scene.uiInputs.buttonStats(false);
    }
    return true;
  }
  if (action !== undefined) {
    ui.processInput(action);
  }
  return true;
};

/** Whether the stats key counts as held down: C presses it and the next C, or leaving the screen, lets go */
let infoShown = false;
/** The screens where the stats key goes to the filters instead of showing more */
const FILTER_MODES = [UiMode.STARTER_SELECT, UiMode.POKEDEX, UiMode.POKEDEX_PAGE];

/**
 * A frame drawn over the one before without clearing the screen first, so it never flickers: each line overwrites its
 * row and clears what is left of it, and the rows below the frame are cleared. Terminals that support it show the
 * frame all at once (synchronized output); others ignore the codes.
 */
const onScreen = (frame: string): string =>
  `\u001b[?2026h\u001b[H${frame.split("\n").join("\u001b[K\n")}\u001b[K\u001b[J\u001b[?2026l`;

const scriptPath = process.env.POKEROGUE_TERM_INPUT;
let last = "";
let lastMode = ui.mode;
/** When the screen started to describe nothing, while it does */
let undescribedSince: number | undefined;
const draw = () => {
  // Messages from before the title or starter screens are stale once there
  if (ui.mode !== lastMode && (ui.mode === UiMode.TITLE || ui.mode === UiMode.STARTER_SELECT)) {
    log.length = 0;
  }
  // The stats key held on one screen is let go on leaving it, so the next press there shows it again
  if (ui.mode !== lastMode && infoShown) {
    infoShown = false;
    scene.uiInputs.buttonStats(false);
  }
  lastMode = ui.mode;
  // Between screens the game can show one that describes nothing yet for a moment (the title, the Pokédex as they
  // open); keep what is on screen then (the last frame, or the loading screen) rather than flash a notice
  const now = performance.now();
  if (screenText() !== undefined) {
    undescribedSince = undefined;
  } else if (now - (undescribedSince ??= now) < 1000) {
    return;
  }
  // Output written to a file keeps every frame, without colour, so the run can be read back afterwards;
  // each frame's separator carries the seconds since the client started, to show the game's pacing
  let frame: string;
  if (process.stdout.isTTY) {
    const drawn = renderLookWithHits(look, buildFrame(), labels, screenWidth());
    frame = drawn.text;
    // The frame is written from the top-left corner, so its lines are the screen's rows
    shownHits = drawn.hits;
  } else {
    frame = fileColours ? renderLook(look, buildFrame(), labels, screenWidth()) : render();
  }
  if (frame !== last) {
    last = frame;
    process.stdout.write(
      process.stdout.isTTY ? onScreen(frame) : `\n---------- ${(performance.now() / 1000).toFixed(2)}s\n${frame}\n`,
    );
  }
};

const crash = (error: unknown) => {
  stopLoading();
  console.error(error instanceof Error ? error.stack : String(error));
  restoreTerminal();
  process.stderr.write(`${labels.crashed(error instanceof Error ? error.message : String(error), errorLog)}\n`);
  process.exit(1);
};
process.on("uncaughtException", crash);
process.on("unhandledRejection", crash);
stopLoading();
setInterval(draw, 50);

const finish = () => {
  draw();
  restoreTerminal();
  process.exit(0);
};

if (scriptPath) {
  // Scripted play, one step per line: a key (`enter`, `down`, ...), `wait <text>` until the screen shows the text,
  // `<key> until <text>` to keep pressing the key until it does (at most 60 times), or `click <text>` to click
  // the first option whose text contains it.
  const steps = fs
    .readFileSync(scriptPath, "utf8")
    .split("\n")
    .map(line => line.trim())
    .filter(Boolean);
  let tries = 0;
  const next = () => {
    const step = steps[0];
    if (step === undefined) {
      finish();
      return;
    }
    const clicked = /^click (.+)$/.exec(step)?.[1];
    if (clicked !== undefined) {
      const { hits } = renderLookWithHits(look, buildFrame(), labels, screenWidth());
      const options = ui.getScreenText()?.options ?? [];
      const target = hits.find(hit => options[hit.index]?.includes(clicked));
      shownHits = hits;
      if (target) {
        click(target.row, target.from);
      }
      steps.shift();
      setTimeout(next, 300);
      return;
    }
    const [, key, text] = /^(?:(\S+) until|wait) (.+)$/.exec(step) ?? [undefined, step, undefined];
    if (text !== undefined && (render().includes(text) || ++tries > 60)) {
      steps.shift();
      tries = 0;
    } else if (key !== undefined && !press(SCRIPT_KEYS[key] ?? key)) {
      finish();
      return;
    } else if (text === undefined) {
      steps.shift();
    }
    setTimeout(next, 300);
  };
  setTimeout(next, 300);
} else {
  process.stdin.setRawMode(true);
  // Report mouse clicks, with positions in the SGR form (`ESC [ < button ; column ; row M`)
  process.stdout.write("\u001b[?1000h\u001b[?1006h");
  process.stdin.on("data", data => {
    const keys = data.toString().replace(MOUSE, (_, button: string, col: string, row: string, edge: string) => {
      // A left-button press; the terminal counts rows and columns from 1
      if (button === "0" && edge === "M") {
        click(Number(row) - 1, Number(col) - 1);
      }
      return "";
    });
    if (keys && !press(keys)) {
      finish();
    }
  });
}
