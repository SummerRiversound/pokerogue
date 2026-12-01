/*
 * Prototype: play a battle in the terminal using only `UI#getScreenText`.
 *
 * Run with:
 *   CI=1 POKEROGUE_TERM=1 pnpm vitest run test/term/play.test.ts
 * (`CI=1` stops Vitest's live progress lines from drawing over the game)
 *
 * Keys: arrows or WASD move the cursor, Enter/Z/Space confirms, Backspace/X/Esc goes back, Q quits.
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
import { GameManager } from "#test/framework/game-manager";
import { UI } from "#ui/ui";
import fs from "node:fs";
import tty from "node:tty";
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

/** Name the script keys used by {@linkcode POKEROGUE_TERM_INPUT} files, which cannot hold raw control characters */
const SCRIPT_KEYS: Record<string, string> = { up: "w", down: "s", left: "a", right: "d", enter: "z", back: "x" };

// shortcut: the HP bars are not described by `getScreenText` yet, so read them from the field directly
function describePokemon(pokemon: Pokemon): string {
  const side = pokemon.isPlayer() ? "You " : "Foe ";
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
      const lines = game.scene.getField(true).map(describePokemon);
      lines.push("", ...log.slice(-6).map(message => `  ${message}`), "");
      const screen = ui.getScreenText();
      if (screen) {
        if (screen.message && screen.message !== log.at(-1)) {
          lines.push(screen.message);
        }
        screen.options?.forEach((option, i) => lines.push(`${i === screen.cursor ? ">" : " "} ${option}`));
      } else {
        lines.push(`(${UiMode[ui.mode]} has no text yet)`);
      }
      const messageHandler = ui.getCurrentMessageHandler();
      if (ui.getHandler() === messageHandler && messageHandler["awaitingActionInput"]) {
        lines.push("▼ Enter");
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
