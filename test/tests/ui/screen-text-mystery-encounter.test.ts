import { Button } from "#enums/buttons";
import { MysteryEncounterOptionMode } from "#enums/mystery-encounter-option-mode";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import { SpeciesId } from "#enums/species-id";
import { TextStyle } from "#enums/text-style";
import { UiMode } from "#enums/ui-mode";
import { getEncounterText } from "#mystery-encounters/encounter-dialogue-utils";
import { GameManager } from "#test/framework/game-manager";
import type { MysteryEncounterUiHandler } from "#ui/mystery-encounter-ui-handler";
import type { ScreenText } from "#ui/ui-handler";
import { stripScreenTextFormatting } from "#ui/ui-handler";
import i18next from "i18next";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { LOOKS, renderLook, stripAnsi } from "../../../scripts/terminal/looks";

const labels = { title: "", battle: "", log: "", message: "", actions: "", you: "", foe: "", next: "" };

const frameOf = (screen: ScreenText | undefined) => ({
  status: [],
  field: [],
  log: [],
  options: screen?.options ?? [],
  ...(screen?.cursor === undefined ? {} : { cursor: screen.cursor }),
  ...(screen?.groups ? { groups: screen.groups } : {}),
  details: [],
  waiting: false,
  footer: { kind: "notice", text: "" } as const,
});

/**
 * Draw the screen in every look, 80 columns wide, and read back the highlighted option's text: the last
 * one marked ▶ (or ›, the full text a cut grid cell is followed by).
 */
function drawnCursor(screen: ScreenText | undefined): string | undefined {
  const drawn = LOOKS.map(look => {
    const marked = stripAnsi(renderLook(look, frameOf(screen), labels, 80)).match(/[▶❯›] ?\S+(?: \S+)*/g);
    return marked?.at(-1)?.replace(/^[▶❯›] ?/, "");
  });
  expect(new Set(drawn).size).toBe(1);
  return drawn[0];
}

/** Where the highlighted cell is drawn: its line and column, from the first ▶ (the cell, not its full text under the grid) */
function drawnSpot(screen: ScreenText | undefined): { line: number; col: number } {
  const lines = stripAnsi(renderLook("panels", frameOf(screen), labels, 80)).split("\n");
  const line = lines.findIndex(text => text.includes("▶"));
  return { line, col: lines[line].indexOf("▶") };
}

/** One visited cursor position: where the game puts its cursor image, and where the terminal draws the cursor */
interface Spot {
  name: string;
  x: number;
  y: number;
  line: number;
  col: number;
}

/**
 * Assert the drawing keeps the game's arrangement: what the game puts higher is drawn on an earlier line, things on
 * one row of the game share a line in their order, and nothing drawn left of another is right of it in the game.
 */
function expectGameArrangement(spots: Spot[]): void {
  for (const a of spots) {
    for (const b of spots) {
      const sameRow = Math.abs(a.y - b.y) <= 1;
      const where = `${a.name} against ${b.name}`;
      if (sameRow) {
        expect(a.line, where).toBe(b.line);
      } else {
        expect(Math.sign(a.line - b.line), where).toBe(Math.sign(a.y - b.y));
      }
      if (Math.abs(a.x - b.x) > 1 && sameRow) {
        expect(Math.sign(a.col - b.col), where).toBe(Math.sign(a.x - b.x));
      } else if (Math.abs(a.x - b.x) > 1) {
        expect(Math.sign(a.col - b.col) * Math.sign(a.x - b.x), where).toBeGreaterThanOrEqual(0);
      }
    }
  }
}

describe("UI - mystery encounter screen text", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({
      type: Phaser.HEADLESS,
    });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override.startingWave(12).mysteryEncounterChance(100);
  });

  /** Run to the encounter's option screen, past its intro and the delay that blocks input at first */
  async function runToOptions(type: MysteryEncounterType, party: SpeciesId[]): Promise<MysteryEncounterUiHandler> {
    await game.runToMysteryEncounter(type, party);
    game.onNextPrompt("MysteryEncounterPhase", UiMode.MESSAGE, () => {
      game.scene.ui.getHandler().processInput(Button.ACTION);
    });
    await game.phaseInterceptor.to("MysteryEncounterPhase");
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.MYSTERY_ENCOUNTER));
    const handler = game.scene.ui.getHandler() as MysteryEncounterUiHandler;
    handler.unblockInput();
    return handler;
  }

  /** A dialogue key as the encounter fills it in, without formatting */
  function encounterText(key: string | undefined): string {
    return stripScreenTextFormatting(getEncounterText(key, TextStyle.TOOLTIP_CONTENT) ?? "");
  }

  /** The option buttons' labels as the encounter defines them, the disabled label for an option that cannot be picked */
  function optionLabels(): string[] {
    const encounter = game.scene.currentBattle.mysteryEncounter!;
    return encounter.options.map(option => {
      const met = option.meetsRequirements();
      return encounterText(
        !met && option.dialogue?.disabledButtonLabel
          ? option.dialogue.disabledButtonLabel
          : option.dialogue?.buttonLabel,
      );
    });
  }

  /** What the game highlights, read from its own cursor, option buttons and requirement checks */
  function highlighted(handler: MysteryEncounterUiHandler): string {
    const cursor = handler.getCursor();
    const buttons = handler["optionsContainer"].list as Phaser.GameObjects.Text[];
    expect(handler["cursorObj"]).toBeDefined();
    expect(handler["cursorContainer"].visible).toBe(true);
    const text = stripScreenTextFormatting(buttons[cursor].text);
    const option = handler["encounterOptions"][cursor];
    const disabled =
      option !== undefined
      && !handler["optionsMeetsReqs"][cursor]
      && (option.optionMode === MysteryEncounterOptionMode.DISABLED_OR_DEFAULT
        || option.optionMode === MysteryEncounterOptionMode.DISABLED_OR_SPECIAL);
    return disabled ? `${text} (${i18next.t("settings:disabled")})` : text;
  }

  const viewParty = (): string => i18next.t("mysteryEncounterMessages:viewPartyButton");

  it("describes two options in one row under View Party at its right, with the title, description and highlighted tooltip", async () => {
    await runToOptions(MysteryEncounterType.A_TRAINERS_TEST, [SpeciesId.PIKACHU]);
    const namespace = "mysteryEncounters/aTrainersTest";

    const screen = game.scene.ui.getScreenText();
    // View Party sits up and to the right of the options, in a third column of its own
    expect(screen?.options).toEqual(["", "", viewParty(), ...optionLabels(), ""]);
    expect(screen?.groups).toEqual([{ count: 6, columns: 3 }]);
    expect(screen?.cursor).toBe(3);
    expect(screen?.details).toEqual(
      [`${namespace}:title`, `${namespace}:description`, `${namespace}:query`, `${namespace}:option.1.tooltip`].map(
        encounterText,
      ),
    );
    // Moving the cursor swaps the tooltip for the newly highlighted option's
    game.scene.ui.processInput(Button.RIGHT);
    expect(game.scene.ui.getScreenText()?.details?.slice(3)).toEqual([encounterText(`${namespace}:option.2.tooltip`)]);
  });

  it("marks an option the party cannot pick as disabled, with its own label and tooltip", async () => {
    // Abra can learn neither Surf nor Fly, so the first two of the three options cannot be picked
    await runToOptions(MysteryEncounterType.LOST_AT_SEA, [SpeciesId.ABRA]);
    const options = game.scene.currentBattle.mysteryEncounter!.options;
    expect(options[0].optionMode).toBe(MysteryEncounterOptionMode.DISABLED_OR_DEFAULT);
    expect(options[0].meetsRequirements()).toBe(false);

    const screen = game.scene.ui.getScreenText();
    const disabled = i18next.t("settings:disabled");
    const [first, second, third] = optionLabels();
    expect(screen?.options).toEqual([
      "",
      "",
      viewParty(),
      `${first} (${disabled})`,
      `${second} (${disabled})`,
      "",
      third,
      "",
      "",
    ]);
    expect(screen?.groups).toEqual([{ count: 9, columns: 3 }]);
    expect(screen?.details?.at(-1)).toBe(encounterText("mysteryEncounters/lostAtSea:option.1.tooltipDisabled"));
  });

  for (const { count, type, party, presses } of [
    {
      count: 2,
      type: MysteryEncounterType.A_TRAINERS_TEST,
      party: [SpeciesId.PIKACHU],
      // Across the row and back, up to View Party and down again
      presses: [Button.RIGHT, Button.LEFT, Button.UP, Button.DOWN, Button.LEFT, Button.UP, Button.RIGHT],
    },
    {
      count: 3,
      type: MysteryEncounterType.LOST_AT_SEA,
      party: [SpeciesId.ABRA],
      // Down to the lone option on the second row, then round the top row and through View Party
      presses: [Button.DOWN, Button.UP, Button.RIGHT, Button.RIGHT, Button.LEFT, Button.LEFT, Button.UP, Button.DOWN],
    },
    {
      count: 4,
      type: MysteryEncounterType.DEPARTMENT_STORE_SALE,
      party: [SpeciesId.PIKACHU],
      // Round the two-by-two box, then out to View Party from its right side and back
      presses: [
        Button.RIGHT,
        Button.DOWN,
        Button.LEFT,
        Button.UP,
        Button.DOWN,
        Button.RIGHT,
        Button.UP,
        Button.RIGHT,
        Button.LEFT,
        Button.UP,
        Button.DOWN,
      ],
    },
  ]) {
    it(`draws the cursor where the game's arrows put it with ${count} options and View Party`, async () => {
      const handler = await runToOptions(type, party);
      expect(game.scene.currentBattle.mysteryEncounter!.options).toHaveLength(count);
      const seen = new Set<number>();
      const spots: Spot[] = [];
      for (const button of presses) {
        game.scene.ui.processInput(button);
        seen.add(handler.getCursor());
        const screen = game.scene.ui.getScreenText();
        const name = highlighted(handler);
        expect(drawnCursor(screen)).toBe(name);
        // The options, row by row, without the gaps that keep the third column for View Party
        const shown = screen?.options?.slice(3).filter(text => text);
        expect(shown?.map(text => text.replace(/ \(.*\)$/, ""))).toEqual(optionLabels());
        const { x, y } = handler["cursorObj"] as unknown as { x: number; y: number };
        // The test canvas measures no text, so View Party's x (the right edge less its width) is NaN; it is right-aligned
        spots.push({ name, x: Number.isNaN(x) ? game.scene.scaledCanvas.width : x, y, ...drawnSpot(screen) });
      }
      // Every option and View Party was reached
      expect(seen.size).toBe(count + 1);
      expectGameArrangement(spots);
    });
  }
});
