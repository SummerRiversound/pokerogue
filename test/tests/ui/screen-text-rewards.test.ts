import { settings } from "#app/global-settings-manager";
import { AbilityId } from "#enums/ability-id";
import { Button } from "#enums/buttons";
import { MoveId } from "#enums/move-id";
import { ShopCursorTarget } from "#enums/shop-cursor-target";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { SelectModifierPhase } from "#phases/select-modifier-phase";
import { GameManager } from "#test/framework/game-manager";
import { initSceneWithoutEncounterPhase } from "#test/utils/game-manager-utils";
import type { ModifierSelectUiHandler } from "#ui/modifier-select-ui-handler";
import type { ScreenText } from "#ui/ui-handler";
import i18next from "i18next";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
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
 * one row of the game share a line in their order, and with `acrossRows` nothing drawn left of another is right of
 * it in the game.
 */
function expectGameArrangement(spots: Spot[], acrossRows: boolean): void {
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
      } else if (Math.abs(a.x - b.x) > 1 && acrossRows) {
        expect(Math.sign(a.col - b.col) * Math.sign(a.x - b.x), where).toBeGreaterThanOrEqual(0);
      }
    }
  }
}

describe("UI - reward screen text", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    // The game's own canvas size: Manage Items and Check Team are placed from its width
    phaserGame = new Phaser.Game({
      type: Phaser.HEADLESS,
      width: 1920,
      height: 1080,
    });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    settings.update("display", "shopCursorTarget", ShopCursorTarget.REWARDS);
    // A worker may hand this file the canvas of an earlier file's game; pin the width the buttons are placed from
    Object.defineProperty(game.scene.game.canvas, "width", { value: 1920, configurable: true });
    game.override
      .battleStyle("single")
      .ability(AbilityId.BALL_FETCH)
      .moveset([MoveId.TACKLE, MoveId.GROWL])
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH)
      .startingLevel(100)
      .itemRewards([{ name: "RARE_CANDY" }, { name: "LURE" }, { name: "LEFTOVERS" }]);
  });

  afterEach(() => {
    // Back to the canvas's own width for the files after this one
    Reflect.deleteProperty(game.scene.game.canvas, "width");
  });

  const t = (key: string) => i18next.t(`modifierSelectUiHandler:${key}`);

  /** Win the first battle and wait for the reward screen to take input */
  async function runToRewards(): Promise<ModifierSelectUiHandler> {
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    const handler = game.scene.ui.handlers[UiMode.MODIFIER_SELECT] as ModifierSelectUiHandler;
    // The test canvas measures no text; give the two right-hand buttons widths like the game font's, which place them
    handler["transferButtonWidth"] = 300;
    handler["checkButtonWidth"] = 250;
    game.move.select(MoveId.TACKLE);
    await game.doKillOpponents();
    await game.phaseInterceptor.to("SelectModifierPhase");
    await vi.waitFor(() => expect(handler["awaitingActionInput"]).toBe(true));
    return handler;
  }

  /** What the game highlights, read from its own row and column cursors */
  function highlighted(handler: ModifierSelectUiHandler): string {
    const row = handler["rowCursor"];
    const column = handler.getCursor();
    if (row === 0) {
      return [t("reroll"), t("manageItems"), t("checkTeam"), t("lockRarities")][column];
    }
    if (row === 1 && handler.options.length === 0) {
      return t("continueNextWaveButton");
    }
    const items = row === 1 ? handler.options : handler.shopOptionsRows.at(-(row - 1))!;
    return items[column].modifierTypeOption.type!.name;
  }

  /** Press each button, checking after every press that the drawn cursor is the game's, and collect where it was */
  function press(handler: ModifierSelectUiHandler, buttons: Button[]): Spot[] {
    return buttons.map(button => {
      game.scene.ui.processInput(button);
      const screen = game.scene.ui.getScreenText();
      const name = highlighted(handler);
      // A shop item's cell carries its price after the name, Reroll its cost
      expect(drawnCursor(screen)).toMatch(new RegExp(`^${name}( ₽[\\d,]+)?$`));
      const cursorObj = handler["cursorObj"] as unknown as { x: number; y: number };
      return { name, x: cursorObj.x, y: cursorObj.y, ...drawnSpot(screen) };
    });
  }

  it("draws two shop rows, the rewards, then Reroll over Lock Rarities, Manage Items and Check Team", async () => {
    // From wave 81 the shop sells more than one row holds
    game.override
      .startingWave(81)
      .disableTrainerWaves()
      .startingModifier([{ name: "LOCK_CAPSULE" }])
      .startingHeldItems([{ name: "LEFTOVERS" }]);
    const handler = await runToRewards();
    expect(handler.shopOptionsRows.map(row => row.length)).toEqual([7, 3]);

    const screen = game.scene.ui.getScreenText();
    expect(screen?.groups).toEqual([
      { count: 7, columns: 7 },
      { count: 3, columns: 3 },
      { count: 3, columns: 3 },
      { count: 6, columns: 3 },
    ]);
    expect(screen?.options?.slice(10, 13)).toEqual(["Rare Candy", "Lure", "Leftovers"]);
    // The rarity the highlighted reward's colour shows (its name is already the highlighted option), and the party's
    // luck shown beside the rewards
    expect(screen?.options?.[screen?.cursor ?? -1]).toBe("Rare Candy");
    expect(screen?.details?.[0]).toBe("Common");
    expect(screen?.details?.[1]).toMatch(/^Luck: \S+$/);
    game.scene.ui.processInput(Button.RIGHT);
    game.scene.ui.processInput(Button.RIGHT);
    expect(game.scene.ui.getScreenText()?.details?.[0]).toBe("Rogue");
    game.scene.ui.processInput(Button.LEFT);
    game.scene.ui.processInput(Button.LEFT);
    expect(screen?.options?.slice(13).map(text => text.replace(/ ₽[\d,]+$/, ""))).toEqual([
      t("reroll"),
      "",
      "",
      t("lockRarities"),
      t("manageItems"),
      t("checkTeam"),
    ]);

    const spots = press(handler, [
      // Rewards down to Reroll and Lock Rarities, up and down between them
      Button.DOWN,
      Button.DOWN,
      Button.UP,
      Button.DOWN,
      // Along the bottom line and round, then back
      Button.RIGHT,
      Button.RIGHT,
      Button.RIGHT,
      Button.LEFT,
      Button.LEFT,
      Button.LEFT,
      Button.LEFT,
      // Up from Check Team to the last reward, across, down to Manage Items and up again
      Button.UP,
      Button.LEFT,
      Button.DOWN,
      Button.UP,
      // Up through both shop rows, between them, and round each
      Button.UP,
      Button.UP,
      Button.DOWN,
      Button.RIGHT,
      Button.RIGHT,
      Button.LEFT,
      Button.UP,
      Button.RIGHT,
      // Off the top shop row onto the bottom line, and from it back to the top
      Button.UP,
      Button.DOWN,
      Button.DOWN,
      Button.DOWN,
      Button.DOWN,
      Button.DOWN,
      Button.RIGHT,
      Button.DOWN,
      Button.UP,
      Button.RIGHT,
      Button.DOWN,
      Button.UP,
    ]);
    // Every shop row, the rewards and every button were visited
    expect(new Set(spots.map(spot => spot.name)).size).toBeGreaterThanOrEqual(12);
    expectGameArrangement(spots, false);
  });

  it("leaves a gap for Manage Items when no one holds an item, and draws Reroll level with Check Team", async () => {
    const handler = await runToRewards();
    expect(handler["transferButtonContainer"].visible).toBe(false);

    const screen = game.scene.ui.getScreenText();
    expect(screen?.groups?.slice(-2)).toEqual([
      { count: 3, columns: 3 },
      { count: 3, columns: 3 },
    ]);
    expect(screen?.options?.slice(-2)).toEqual(["", t("checkTeam")]);

    const spots = press(handler, [
      Button.DOWN,
      Button.RIGHT,
      Button.RIGHT,
      Button.LEFT,
      Button.LEFT,
      Button.UP,
      Button.RIGHT,
      Button.RIGHT,
      Button.DOWN,
      Button.UP,
      Button.LEFT,
      Button.DOWN,
      Button.UP,
      Button.UP,
      Button.DOWN,
    ]);
    expectGameArrangement(spots, true);
  });

  it("draws Continue in the middle of the rewards row when there are no rewards", async () => {
    initSceneWithoutEncounterPhase(game.scene, [SpeciesId.PIKACHU]);
    game.scene.currentBattle.waveIndex = 5;
    const handler = game.scene.ui.handlers[UiMode.MODIFIER_SELECT] as ModifierSelectUiHandler;
    handler["transferButtonWidth"] = 300;
    handler["checkButtonWidth"] = 250;
    game.scene.phaseManager.unshiftPhase(
      new SelectModifierPhase(0, undefined, {
        guaranteedModifierTypeFuncs: [],
        fillRemaining: false,
        rerollMultiplier: -1,
      }),
    );
    await game.phaseInterceptor.to("SelectModifierPhase");
    await vi.waitFor(() => expect(handler["awaitingActionInput"]).toBe(true));
    expect(handler.options).toHaveLength(0);

    const screen = game.scene.ui.getScreenText();
    const shop = handler.shopOptionsRows.flat().length;
    expect(screen?.options?.slice(shop, shop + 3)).toEqual(["", t("continueNextWaveButton"), ""]);
    expect(screen?.groups?.slice(-2)).toEqual([
      { count: 3, columns: 3 },
      { count: 3, columns: 3 },
    ]);

    const spots = press(handler, [
      Button.DOWN,
      Button.UP,
      Button.RIGHT,
      Button.UP,
      Button.UP,
      Button.RIGHT,
      Button.DOWN,
      Button.DOWN,
      Button.LEFT,
      Button.UP,
    ]);
    expect(spots.map(spot => spot.name)).toContain(t("continueNextWaveButton"));
    expectGameArrangement(spots, true);
  });
});
