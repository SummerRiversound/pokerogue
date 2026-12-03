/*
 * Prototype: play PokéRogue in the terminal using only `UI#getScreenText`.
 *
 * Run from the repository root with:
 *   VITE_BYPASS_LOGIN=1 npx vite-node --config scripts/terminal/vite.config.ts scripts/terminal/play.ts
 *
 * Keys: arrows or WASD move the cursor, Enter/Z/Space confirms, Backspace/X/Esc goes back, Q quits.
 * The letter keys also work while a Korean input method is on.
 * Set POKEROGUE_TERM_LANG to a game language code (e.g. `ko`); it defaults to the language of `LANG`, else English.
 * Set POKEROGUE_TERM_INPUT to a file of keys to play without a terminal (one key per line).
 * The game's browser storage (settings and saves) is kept in `~/.pokerogue-term/local-storage.json`.
 *
 * shortcut: the game is booted with the test harness's stand-ins for Phaser's renderer (`GameWrapper` and its mocks);
 * a client that ships needs those stand-ins moved out of `test/`.
 */

import { errorLog } from "./browser-env";
import { startLoading, stopLoading } from "./loading";
// The same start-up imports as the game's entry point (`src/main.ts`), in the same order
import "#app/polyfills";
import "#init/init-manifest";
import "#app/i18n";

import { BattleScene } from "#app/battle-scene";
import { settings } from "#app/global-settings-manager";
import { getStatusEffectDescriptor } from "#data/status-effect";
import { Button } from "#enums/buttons";
import { StatusEffect } from "#enums/status-effect";
import { UiMode } from "#enums/ui-mode";
import { initializeGame } from "#init/init";
import { SUPPORTED_LANGUAGE_ENTRIES } from "#system/supported-languages";
import { GameWrapper } from "#test/framework/game-wrapper";
import { MockImage } from "#test/mocks/mocks-container/mock-image";
import { UI } from "#ui/ui";
import fs from "node:fs";
import { dirname, join } from "node:path";
import i18next from "i18next";
import Phaser from "phaser";
import BBCodeText from "phaser4-rex-plugins/plugins/bbcodetext";
import { findOption } from "./find-option";
import { type Frame, LOOKS, type LookName, renderLook } from "./looks";

// Taken before the stand-in text objects replace them with loggers
const realShowText = UI.prototype.showText;
const realShowDialogue = UI.prototype.showDialogue;

const KEYS: Record<string, Button | "quit"> = {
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
    next: "▼ Space",
    noText: (mode: string) => `(${mode} has no text yet)`,
    keys: [
      ["↑↓", "move"],
      ["←→", "10 rows"],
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
    next: "▼ Space",
    noText: (mode: string) => `(${mode} 화면은 아직 글자로 볼 수 없어요)`,
    keys: [
      ["↑↓", "이동"],
      ["←→", "10줄"],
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
  const wanted = process.env.POKEROGUE_TERM_LANG ?? process.env.LANG?.split(/[_.]/)[0] ?? "en";
  return wanted in SUPPORTED_LANGUAGE_ENTRIES ? wanted : "en";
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
    process.stdout.write("\u001b[?25h\u001b[?1049l");
  }
  if (process.stdin.isTTY) {
    process.stdin.setRawMode(false);
  }
};
const screenWidth = () => Math.min(process.stdout.columns || 80, 100);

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

const log: string[] = [];
// Keep the real message functions, and record every message since text is never animated here
const logged = <F extends (text: string, ...rest: any[]) => void>(fn: F) =>
  function (this: UI, text: string, ...rest: any[]) {
    const message = cleanMessage(text);
    // A message with `$` page breaks comes back here once per page; log the pages, not the whole
    if (message && !text.includes("$") && log.at(-1) !== message) {
      log.push(message);
    }
    return fn.call(this, text, ...rest);
  };
for (const [name, fn] of [
  ["showText", logged(realShowText)],
  ["showDialogue", logged(realShowDialogue)],
] as const) {
  Object.defineProperty(UI.prototype, name, { get: () => fn, set: () => {}, configurable: true });
}

const wrapper = new GameWrapper(new Phaser.Game({ type: Phaser.HEADLESS }), false);
const scene = new BattleScene();
// Builds the scene and starts the game at its first phase (login, skipped by VITE_BYPASS_LOGIN, then the title)
startLoading(labels.loadingScreen);
await wrapper.setScene(scene);
const ui = scene.ui;

/** The key help for the current screen: the starter screen adds Enter, which starts the run there */
const screenKeys = (): [string, string][] =>
  ui.mode === UiMode.STARTER_SELECT
    ? [...labels.keys.slice(0, 3), ["Enter", i18next.t("common:start")], ...labels.keys.slice(3)]
    : labels.keys;

/** Gather what the screen shows right now, before any look is applied */
/**
 * Whether the game waits for a key to continue a message. It does only while the message box still has
 * something to run on that key: its `awaitingActionInput` flag alone stays set after the key has been used.
 */
const waitsToContinue = (): boolean => {
  const messageHandler = ui.getCurrentMessageHandler();
  return (
    ui.getHandler() === messageHandler && !!messageHandler["awaitingActionInput"] && !!messageHandler["onActionInput"]
  );
};

const buildFrame = (): Frame => {
  const battle = scene.currentBattle;
  const screen = ui.getScreenText();
  const message = screen ? screen.message : labels.noText(UiMode[ui.mode]);
  const waiting = waitsToContinue();
  // The message waiting for Enter is shown with ▼ Enter instead of as the newest log line
  const moveToPrompt = waiting && message !== undefined && message === log.at(-1);
  return {
    status: battle ? [`${i18next.t("menu:wave")} ${battle.waveIndex}`, `₽${scene.money.toLocaleString()}`] : [],
    // shortcut: the HP bars are not described by `getScreenText` yet, so read them from the field directly
    // Foes first, as the game places them above your side
    field: [...scene.getField(true)]
      .sort((a, b) => Number(a.isPlayer()) - Number(b.isPlayer()))
      .map(pokemon => ({
        foe: !pokemon.isPlayer(),
        name: pokemon.getNameToRender(),
        level: pokemon.level,
        hp: pokemon.hp,
        maxHp: pokemon.getMaxHp(),
        ...(pokemon.status && pokemon.status.effect !== StatusEffect.NONE
          ? { status: getStatusEffectDescriptor(pokemon.status.effect) }
          : {}),
      })),
    log: moveToPrompt ? log.slice(-7, -1) : log.slice(-6),
    ...(message && (waiting || message !== log.at(-1)) ? { prompt: message } : {}),
    options: screen?.options ?? [],
    ...(screen?.cursor === undefined ? {} : { cursor: screen.cursor }),
    details: screen?.details ?? [],
    waiting,
    footer:
      search === undefined
        ? notice
          ? { kind: "notice", text: notice }
          : { kind: "keys", keys: waiting ? labels.continueKeys : screenKeys() }
        : { kind: "search", label: labels.search, query: search, keys: labels.searchKeys },
  };
};

/** The screen as plain text, without colour: for output written to a file, and what input scripts wait for */
const render = (): string => {
  const frame = buildFrame();
  const lines = frame.field.map(
    row =>
      `${row.foe ? labels.foe : labels.you} ${row.name} Lv.${row.level}  HP ${row.hp}/${row.maxHp}`
      + (row.status ? ` [${row.status}]` : ""),
  );
  lines.push("", ...frame.log.map(message => `  ${message}`), "");
  if (frame.prompt) {
    lines.push(frame.prompt);
  }
  // Long lists (hundreds of starters) show only the rows around the cursor; a screen without one is shown whole
  const pageSize = frame.cursor === undefined ? frame.options.length : 15;
  const first = Math.max(0, Math.min((frame.cursor ?? 0) - 7, frame.options.length - pageSize));
  const shown = frame.options.slice(first, first + pageSize);
  lines.push(...(first > 0 ? ["  …"] : []));
  shown.forEach((option, i) => lines.push(`${first + i === frame.cursor ? ">" : " "} ${option}`));
  lines.push(...(first + shown.length < frame.options.length ? ["  …"] : []));
  lines.push(...frame.details.map(detail => `  [${detail}]`), ...(frame.waiting ? [labels.next] : []));
  const { footer } = frame;
  lines.push(
    "",
    footer.kind === "notice"
      ? footer.text
      : footer.kind === "search"
        ? `${footer.label}: ${footer.query}█`
        : footer.keys.map(([key, does]) => `${key} ${does}`).join(" · "),
  );
  return lines.join("\n");
};

/** What the player has typed after `/`, or `undefined` when not searching */
let search: string | undefined;
/** A one-off line shown in place of the key help until the next key */
let notice: string | undefined;

/**
 * Move the cursor to an option by pressing the game's arrow keys, the way a player would.
 * Going forward: try Right first (the next cell in a grid row), undoing it if it overshoots; then Down
 * (the next item in a list, or a whole row in a grid), walking back Left along the row if that overshoots.
 * Going back is the mirror image. Gives up when no key brings the cursor closer.
 * @returns Whether the cursor reached the target
 */
const moveCursorTo = (target: number): boolean => {
  const cursorNow = () => ui.getScreenText()?.cursor;
  for (let rounds = 0; rounds < 200; rounds++) {
    const from = cursorNow();
    if (from === undefined || from === target) {
      return from === target;
    }
    const forward = target > from;
    const closer = (cursor: number | undefined) =>
      cursor !== undefined && (forward ? cursor > from && cursor <= target : cursor < from && cursor >= target);
    const along = forward ? Button.RIGHT : Button.LEFT;
    const alongBack = forward ? Button.LEFT : Button.RIGHT;

    ui.processInput(along);
    if (closer(cursorNow())) {
      continue;
    }
    if (cursorNow() !== from) {
      ui.processInput(alongBack);
      if (cursorNow() !== from) {
        return false;
      }
    }

    ui.processInput(forward ? Button.DOWN : Button.UP);
    let now = cursorNow();
    // A grid jumped a whole row past the target: walk back along the new row
    while (now !== undefined && (forward ? now > target : now < target)) {
      ui.processInput(alongBack);
      const next = cursorNow();
      if (next === now) {
        break;
      }
      now = next;
    }
    if (!closer(now)) {
      return false;
    }
  }
  return false;
};

/** Handle a key while searching: type, erase, Enter to jump to the next match, Esc to stop */
const typeSearch = (key: string, query: string): void => {
  if (key === "\r") {
    search = undefined;
    const screen = ui.getScreenText();
    const match = findOption(screen?.options ?? [], query, screen?.cursor ?? -1);
    if (match === undefined) {
      notice = labels.notFound(query);
    } else {
      moveCursorTo(match);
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
  if ((action === Button.UP || action === Button.DOWN) && stepListCursor(action === Button.DOWN ? 1 : -1)) {
    return true;
  }
  if ((action === Button.LEFT || action === Button.RIGHT) && stepListCursor(action === Button.RIGHT ? 10 : -10)) {
    return true;
  }
  // Enter starts the run from the starter screen, as in the game (Space and Z select there);
  // while a message there waits, Enter continues it like everywhere else
  if (key === "\r" && ui.mode === UiMode.STARTER_SELECT && !waitsToContinue()) {
    ui.processInput(Button.SUBMIT);
    return true;
  }
  if (action !== undefined) {
    ui.processInput(action);
  }
  return true;
};

/**
 * In the list the terminal draws, Up and Down move one row and Left and Right ten, even where the game
 * lays the options out as a grid (the starters, the 2×2 command menu), whose own Left and Right would
 * wrap around rows and jump to its side buttons. The classic look draws four or fewer options as the
 * game's grid, so there the game's own arrows already match.
 * @returns Whether the key was used here; when it was not, it goes to the game as usual
 */
const stepListCursor = (step: number): boolean => {
  const screen = ui.getScreenText();
  const options = screen?.options ?? [];
  if (screen?.cursor === undefined || (look === "classic" && options.length <= 4)) {
    return false;
  }
  const starters = ui.mode === UiMode.STARTER_SELECT;
  // shortcut: on the starter screen only the starters take list steps. The party (✓) and the Start and
  // Random buttons after them sit outside the game's grid, and its arrows do not lead back from them the
  // way they lead there; Enter starts the run and Esc drops the last party member instead
  const last = starters ? options.findIndex(option => option.startsWith("✓ ")) : -1;
  const end = starters ? (last === -1 ? options.length - 2 : last) - 1 : options.length - 1;
  if (screen.cursor > end) {
    return false;
  }
  const direction = Math.sign(step);
  // A ten-row jump is ten one-row steps, so it lands where pressing Up or Down ten times would
  for (let taken = 0; taken < Math.abs(step); taken++) {
    const from = ui.getScreenText()?.cursor ?? -1;
    const target = from + direction;
    if (target < 0 || target > end || !moveCursorTo(target)) {
      // At either end of the list the key does nothing here, except a single step outside the starter
      // screen, which the game gets (a list there may wrap around, as the party screen does)
      return taken > 0 || starters || Math.abs(step) > 1;
    }
  }
  return true;
};

const scriptPath = process.env.POKEROGUE_TERM_INPUT;
let last = "";
let lastMode = ui.mode;
const draw = () => {
  // Messages from before the title or starter screens are stale once there
  if (ui.mode !== lastMode && (ui.mode === UiMode.TITLE || ui.mode === UiMode.STARTER_SELECT)) {
    log.length = 0;
  }
  lastMode = ui.mode;
  // Output written to a file keeps every frame, without colour, so the run can be read back afterwards
  const frame = process.stdout.isTTY ? renderLook(look, buildFrame(), labels, screenWidth()) : render();
  if (frame !== last) {
    last = frame;
    process.stdout.write(process.stdout.isTTY ? `\u001b[2J\u001b[H${frame}\n` : `\n----------\n${frame}\n`);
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
  // or `<key> until <text>` to keep pressing the key until it does (at most 60 times).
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
  process.stdin.on("data", data => {
    if (!press(data.toString())) {
      finish();
    }
  });
}
