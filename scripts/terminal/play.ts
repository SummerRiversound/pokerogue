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
import type { Pokemon } from "#field/pokemon";
import { initializeGame } from "#init/init";
import { SUPPORTED_LANGUAGE_ENTRIES } from "#system/supported-languages";
import { GameWrapper } from "#test/framework/game-wrapper";
import { MockImage } from "#test/mocks/mocks-container/mock-image";
import { UI } from "#ui/ui";
import fs from "node:fs";
import i18next from "i18next";
import Phaser from "phaser";
import BBCodeText from "phaser4-rex-plugins/plugins/bbcodetext";
import { findOption } from "./find-option";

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
    you: "You",
    foe: "Foe",
    next: "▼ Enter",
    noText: (mode: string) => `(${mode} has no text yet)`,
    help: "Arrows/WASD move · Enter/Z select · Esc/X back · / search · Q quit",
    search: "Search",
    notFound: (query: string) => `No match for "${query}"`,
    crashed: (message: string, logPath: string) => `The game stopped: ${message}\nDetails: ${logPath}`,
  },
  ko: {
    you: "나",
    foe: "상대",
    next: "▼ Enter",
    noText: (mode: string) => `(${mode} 화면은 아직 글자로 볼 수 없어요)`,
    help: "방향키/WASD 이동 · Enter/Z 선택 · Esc/X 뒤로 · / 검색 · Q 끝내기",
    search: "검색",
    notFound: (query: string) => `"${query}"에 맞는 항목이 없어요`,
    crashed: (message: string, logPath: string) => `게임이 멈췄어요: ${message}\n자세한 기록: ${logPath}`,
  },
};

/** Name the script keys used by `POKEROGUE_TERM_INPUT` files, which cannot hold raw control characters */
const SCRIPT_KEYS: Record<string, string> = {
  up: "\u001b[A",
  down: "\u001b[B",
  left: "\u001b[D",
  right: "\u001b[C",
  enter: "\r",
  back: "\u001b",
};

/** @returns The game language to play in: `POKEROGUE_TERM_LANG`, else the language part of `LANG`, else English */
function pickLanguage(): string {
  const wanted = process.env.POKEROGUE_TERM_LANG ?? process.env.LANG?.split(/[_.]/)[0] ?? "en";
  return wanted in SUPPORTED_LANGUAGE_ENTRIES ? wanted : "en";
}

// shortcut: the HP bars are not described by `getScreenText` yet, so read them from the field directly
function describePokemon(pokemon: Pokemon, sideLabels: (typeof LABELS)["en"]): string {
  const side = pokemon.isPlayer() ? sideLabels.you : sideLabels.foe;
  const status =
    pokemon.status && pokemon.status.effect !== StatusEffect.NONE
      ? ` [${getStatusEffectDescriptor(pokemon.status.effect)}]`
      : "";
  return `${side} ${pokemon.getNameToRender()} Lv.${pokemon.level}  HP ${pokemon.hp}/${pokemon.getMaxHp()}${status}`;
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
await wrapper.setScene(scene);
const ui = scene.ui;

const render = (): string => {
  const lines = scene.getField(true).map(pokemon => describePokemon(pokemon, labels));
  lines.push("", ...log.slice(-6).map(message => `  ${message}`), "");
  const screen = ui.getScreenText();
  if (screen) {
    if (screen.message && screen.message !== log.at(-1)) {
      lines.push(screen.message);
    }
    // Long lists (hundreds of starters) show only the rows around the cursor
    // A screen without a cursor is something to read (a summary), so it is shown whole
    const options = screen.options ?? [];
    const pageSize = screen.cursor === undefined ? options.length : 15;
    const first = Math.max(0, Math.min((screen.cursor ?? 0) - 7, options.length - pageSize));
    const shown = options.slice(first, first + pageSize);
    lines.push(...(first > 0 ? ["  …"] : []));
    shown.forEach((option, i) => lines.push(`${first + i === screen.cursor ? ">" : " "} ${option}`));
    lines.push(...(first + shown.length < options.length ? ["  …"] : []));
    lines.push(...(screen.details ?? []).map(detail => `  [${detail}]`));
  } else {
    lines.push(labels.noText(UiMode[ui.mode]));
  }
  const messageHandler = ui.getCurrentMessageHandler();
  if (ui.getHandler() === messageHandler && messageHandler["awaitingActionInput"]) {
    lines.push(labels.next);
  }
  lines.push("", search === undefined ? (notice ?? labels.help) : `${labels.search}: ${search}█`);
  return lines.join("\n");
};

/** What the player has typed after `/`, or `undefined` when not searching */
let search: string | undefined;
/** A one-off line shown in place of the key help until the next key */
let notice: string | undefined;

/**
 * Move the cursor to an option by pressing the arrow keys, the way a player would.
 * Lists move one step per Down and grids a whole row, so step down while that does not pass the target,
 * otherwise step right; and the mirror image going up. Gives up when the cursor stops moving.
 */
const moveCursorTo = (target: number): void => {
  const cursorNow = () => ui.getScreenText()?.cursor;
  for (let presses = 0; presses < 500; presses++) {
    const from = cursorNow();
    if (from === undefined || from === target) {
      return;
    }
    const forward = target > from;
    ui.processInput(forward ? Button.DOWN : Button.UP);
    const after = cursorNow();
    if (after === undefined || after === from || (forward ? after > target : after < target)) {
      if (after !== from) {
        ui.processInput(forward ? Button.UP : Button.DOWN);
      }
      ui.processInput(forward ? Button.RIGHT : Button.LEFT);
      if (cursorNow() === from) {
        return;
      }
    }
  }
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
    typeSearch(key, search);
    return true;
  }
  if (key === "/") {
    search = "";
    return true;
  }
  const action = KEYS[key];
  if (action === "quit") {
    return false;
  }
  if (action !== undefined) {
    ui.processInput(action);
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
  const frame = render();
  if (frame !== last) {
    last = frame;
    // Output written to a file keeps every frame so the run can be read back afterwards
    process.stdout.write(process.stdout.isTTY ? `\u001b[2J\u001b[H${frame}\n` : `\n----------\n${frame}\n`);
  }
};

// Play on the terminal's alternate screen with the cursor hidden, and give the screen back however the game ends
const restoreTerminal = () => {
  if (process.stdout.isTTY) {
    process.stdout.write("\u001b[?25h\u001b[?1049l");
  }
  if (process.stdin.isTTY) {
    process.stdin.setRawMode(false);
  }
};
if (process.stdout.isTTY) {
  process.stdout.write("\u001b[?1049h\u001b[?25l");
}
const crash = (error: unknown) => {
  console.error(error instanceof Error ? error.stack : String(error));
  restoreTerminal();
  process.stderr.write(`${labels.crashed(error instanceof Error ? error.message : String(error), errorLog)}\n`);
  process.exit(1);
};
process.on("uncaughtException", crash);
process.on("unhandledRejection", crash);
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
