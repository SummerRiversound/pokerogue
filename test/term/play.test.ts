/*
 * Prototype: play a battle in the terminal using only `UI#getScreenText`.
 *
 * Run with:
 *   CI=1 POKEROGUE_TERM=1 pnpm vitest run test/term/play.test.ts
 * (`CI=1` stops Vitest's live progress lines from drawing over the game)
 *
 * Keys: arrows or WASD move the cursor, Enter/Z/Space confirms, Backspace/X/Esc goes back, Q quits.
 * The letter keys also work while a Korean input method is on.
 * Set POKEROGUE_TERM_LANG to a game language code (e.g. `ko`); it defaults to the language of `LANG`, else English.
 * Set POKEROGUE_TERM_INPUT to a file of keys to play without a terminal (one key per line).
 *
 * shortcut: this boots the game through the test harness because the harness is the only headless boot
 * that exists today; a standalone runner needs its own boot code before it can ship.
 */

import { getStatusEffectDescriptor } from "#data/status-effect";
import { Button } from "#enums/buttons";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { StatusEffect } from "#enums/status-effect";
import { UiMode } from "#enums/ui-mode";
import type { Pokemon } from "#field/pokemon";
import { SUPPORTED_LANGUAGE_ENTRIES } from "#system/supported-languages";
import { GameManager } from "#test/framework/game-manager";
import { UI } from "#ui/ui";
import fs from "node:fs";
import path from "node:path";
import tty from "node:tty";
import i18next from "i18next";
import { HttpResponse, http } from "msw";
import Phaser from "phaser";
import { expect, it } from "vitest";

// Taken before the harness's mock text objects replace them with loggers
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

/** Text the runner draws itself, around what the game describes */
const LABELS = {
  en: { you: "You", foe: "Foe", next: "▼ Enter", noText: (mode: string) => `(${mode} has no text yet)` },
  ko: {
    you: "나",
    foe: "상대",
    next: "▼ Enter",
    noText: (mode: string) => `(${mode} 화면은 아직 글자로 볼 수 없어요)`,
  },
};

/** @returns The game language to play in: `POKEROGUE_TERM_LANG`, else the language part of `LANG`, else English */
function pickLanguage(): string {
  const wanted = process.env.POKEROGUE_TERM_LANG ?? process.env.LANG?.split(/[_.]/)[0] ?? "en";
  return wanted in SUPPORTED_LANGUAGE_ENTRIES ? wanted : "en";
}

/** Name the script keys used by {@linkcode POKEROGUE_TERM_INPUT} files, which cannot hold raw control characters */
const SCRIPT_KEYS: Record<string, string> = { up: "w", down: "s", left: "a", right: "d", enter: "z", back: "x" };

// shortcut: the HP bars are not described by `getScreenText` yet, so read them from the field directly
function describePokemon(pokemon: Pokemon, labels: (typeof LABELS)["en"]): string {
  const side = pokemon.isPlayer() ? labels.you : labels.foe;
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

it.runIf(process.env.POKEROGUE_TERM === "1")(
  "plays a battle in the terminal",
  async () => {
    expect(realShowText.toString()).not.toContain("messageWrapper");

    // The harness only serves English locale files; serve every language straight from the locales folder.
    // Switching before the scene exists lets its first reset translate species, move and item names.
    const language = pickLanguage();
    global.server.use(
      http.get("/locales/*", ({ params }) => {
        try {
          return HttpResponse.json(JSON.parse(fs.readFileSync(path.join("locales", String(params[0])), "utf8")));
        } catch {
          return HttpResponse.json({});
        }
      }),
    );
    await i18next.changeLanguage(language);
    const labels = language === "ko" ? LABELS.ko : LABELS.en;

    const game = new GameManager(new Phaser.Game({ type: Phaser.HEADLESS }));
    const ui = game.scene.ui;
    const log: string[] = [];

    // Keep the real message functions, and record every message since battle text flies by instantly here
    const logged = <F extends (text: string, ...rest: any[]) => void>(fn: F) =>
      function (this: UI, text: string, ...rest: any[]) {
        const message = cleanMessage(text);
        if (message && log.at(-1) !== message) {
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
    // The harness's console prints every phase; only the screen belongs on the terminal
    for (const level of ["log", "info", "debug", "warn"] as const) {
      console[level] = () => {};
    }

    // shortcut: harness-made starters start with no moves, so fix a moveset (this also blocks learning new moves)
    game.override
      .battleStyle("single")
      .moveset([MoveId.THUNDER_SHOCK, MoveId.QUICK_ATTACK, MoveId.TAIL_WHIP, MoveId.GROWL]);
    await game.classicMode.startBattle(SpeciesId.PIKACHU);

    // Hand phase control back to the game so phases start themselves again
    delete (game.scene.phaseManager as any).startCurrentPhase;

    const render = (): string => {
      const lines = game.scene.getField(true).map(pokemon => describePokemon(pokemon, labels));
      lines.push("", ...log.slice(-6).map(message => `  ${message}`), "");
      const screen = ui.getScreenText();
      if (screen) {
        if (screen.message && screen.message !== log.at(-1)) {
          lines.push(screen.message);
        }
        screen.options?.forEach((option, i) => lines.push(`${i === screen.cursor ? ">" : " "} ${option}`));
      } else {
        lines.push(labels.noText(UiMode[ui.mode]));
      }
      const messageHandler = ui.getCurrentMessageHandler();
      if (ui.getHandler() === messageHandler && messageHandler["awaitingActionInput"]) {
        lines.push(labels.next);
      }
      return lines.join("\n");
    };

    const scriptPath = process.env.POKEROGUE_TERM_INPUT;
    let last = "";
    const draw = () => {
      const frame = render();
      if (frame !== last) {
        last = frame;
        // Scripted play keeps every frame so the run can be read back afterwards
        process.stdout.write(scriptPath ? `\n----------\n${frame}\n` : `\u001b[2J\u001b[H${frame}\n`);
      }
    };
    const timer = setInterval(draw, 50);

    const input = scriptPath ? undefined : new tty.ReadStream(fs.openSync("/dev/tty", "r"));
    input?.setRawMode(true);

    const press = (key: string): boolean => {
      const action = KEYS[key];
      if (action === "quit") {
        return false;
      }
      if (action !== undefined) {
        ui.processInput(action);
      }
      return true;
    };

    await new Promise<void>(resolve => {
      const finish = () => {
        clearInterval(timer);
        draw();
        input?.setRawMode(false);
        input?.destroy();
        resolve();
      };
      if (input) {
        input.on("data", data => {
          if (!press(data.toString())) {
            finish();
          }
        });
        return;
      }
      // Scripted play: one key per line, a short pause between keys so the game can catch up
      const keys = fs
        .readFileSync(scriptPath!, "utf8")
        .split("\n")
        .map(line => line.trim())
        .filter(Boolean);
      const next = () => {
        const key = keys.shift();
        if (key === undefined || !press(SCRIPT_KEYS[key] ?? key)) {
          finish();
          return;
        }
        setTimeout(next, 300);
      };
      setTimeout(next, 300);
    });
  },
  24 * 60 * 60 * 1000,
);
