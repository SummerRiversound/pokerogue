import { settings } from "#app/global-settings-manager";
import { speciesDataRegistry } from "#app/global-species-data-registry";
import { Egg, getLegendaryGachaSpeciesForTimestamp } from "#data/egg";
import { AbilityId } from "#enums/ability-id";
import { Button } from "#enums/buttons";
import { EggSkipPreference } from "#enums/egg-skip-preference";
import { EggSourceType } from "#enums/egg-source-types";
import type { EggTier } from "#enums/egg-type";
import { GachaType } from "#enums/gacha-types";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { VoucherType } from "#enums/voucher-type";
import { GameManager } from "#test/framework/game-manager";
import type { EggGachaUiHandler } from "#ui/egg-gacha-ui-handler";
import type { EggHatchSceneUiHandler } from "#ui/egg-hatch-scene-ui-handler";
import type { EggListUiHandler } from "#ui/egg-list-ui-handler";
import type { EggSummaryUiHandler } from "#ui/egg-summary-ui-handler";
import { PokemonInfoContainer } from "#ui/pokemon-info-container";
import { type ScreenText, stripScreenTextFormatting } from "#ui/ui-handler";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { LOOKS, renderLook, stripAnsi } from "../../../scripts/terminal/looks";

const labels = { title: "", battle: "", log: "", message: "", actions: "", you: "", foe: "", next: "" };

/** Draw the screen in every look, 80 columns wide */
function drawAll(screen: ScreenText | undefined): string[] {
  return LOOKS.map(look => {
    const frame = {
      status: [],
      field: [],
      log: [],
      options: screen?.options ?? [],
      ...(screen?.cursor === undefined ? {} : { cursor: screen.cursor }),
      ...(screen?.groups ? { groups: screen.groups } : {}),
      details: [],
      waiting: false,
      footer: { kind: "notice", text: "" } as const,
    };
    return stripAnsi(renderLook(look, frame, labels, 80));
  });
}

/**
 * Draw the screen in every look, 80 columns wide, and read back the highlighted option's text: the last
 * one marked ▶ (or ›, the full text a cut grid cell is followed by).
 */
function drawnCursor(screen: ScreenText | undefined): string | undefined {
  const drawn = drawAll(screen).map(text =>
    text
      .match(/[▶❯›] ?\S+(?: \S+)*/g)
      ?.at(-1)
      ?.replace(/^[▶❯›] ?/, "")
      // A text that fills its cell ends one space before the box's right border
      .replace(/ [│║]$/, ""),
  );
  expect(new Set(drawn).size).toBe(1);
  return drawn[0];
}

/**
 * Which option the cursor is drawn on, for grids whose cells share their text (many eggs of one tier):
 * the same drawing with each option named by its index, so a cursor scrolled out of the shown rows reads as none.
 */
function drawnIndex(screen: ScreenText | undefined): number | undefined {
  const drawn = drawnCursor(screen && { ...screen, options: (screen.options ?? []).map((_, i) => `#${i}`) });
  return drawn === undefined ? undefined : Number(drawn.slice(1));
}

describe("UI - egg screens' text", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({
      type: Phaser.HEADLESS,
    });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .ability(AbilityId.BALL_FETCH)
      .moveset([MoveId.FISSURE, MoveId.SPLASH])
      .startingLevel(200)
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH);
  });

  const makeEggs = (count: number): Egg[] =>
    Array.from(
      { length: count },
      (_, i) =>
        new Egg({
          id: i + 1,
          tier: (i % 4) as EggTier,
          species: SpeciesId.BULBASAUR,
          hatchWaves: 1,
          sourceType: EggSourceType.GACHA_MOVE,
        }),
    );

  describe("egg gacha", () => {
    const openGacha = async (): Promise<EggGachaUiHandler> => {
      await game.runToTitle();
      await game.scene.ui.setOverlayMode(UiMode.EGG_GACHA);
      return game.scene.ui.getHandler() as EggGachaUiHandler;
    };

    /** The pull window's row the game's cursor is on, read from its own text columns */
    const highlightedPull = (handler: EggGachaUiHandler): RegExp => {
      const row = handler["cursor"];
      const columns = handler["eggGachaOptionsContainer"].list
        .filter(obj => typeof (obj as Phaser.GameObjects.Text).text === "string")
        .map(obj => (obj as Phaser.GameObjects.Text).text.split("\n"));
      const [multiplier, count, label, cancel] = columns.map(lines => lines[row]);
      if (cancel) {
        return new RegExp(`^${cancel}$`);
      }
      // The voucher's name comes between the multiplier and the pull count, from its icon
      return new RegExp(`^${multiplier} .+ ${count} ${label}$`);
    };

    /** The machine the game shows, named as on its sign (the legendary one by its Pokémon too) */
    const shownMachine = (handler: EggGachaUiHandler): string => {
      const machine = handler["gachaCursor"];
      const sign = stripScreenTextFormatting(
        (handler["gachaInfoContainers"][machine].getAt(0) as Phaser.GameObjects.Text).text,
      );
      return machine === GachaType.LEGENDARY
        ? `${speciesDataRegistry.getSpecies(getLegendaryGachaSpeciesForTimestamp(Date.now())).name} ${sign}`
        : sign;
    };

    /** The machine marked in the drawing: the bracketed cell of the strip above the pull window */
    /** The machine drawn marked ◆, as far as its cell shows it (a narrow cell cuts it with …) */
    const drawnMachine = (screen: ScreenText | undefined): string | undefined => {
      const marked = drawAll(screen).map(text => /◆ ([^…│║]*?)(?:…|\s{2,}|$)/m.exec(text)?.[1].trim());
      expect(new Set(marked).size).toBe(1);
      return marked[0];
    };

    it("draws the machines as a row above the pull window, Left/Right moving between them and Up/Down down the window", async () => {
      const handler = await openGacha();

      const screen = game.scene.ui.getScreenText();
      // The pull window sits to the right of the machine, as the game draws it
      expect(screen?.groups).toEqual([
        { count: 3, columns: 3 },
        { count: 6, columns: 1, beside: true },
      ]);
      expect(screen?.options?.at(-1)).toBe("Cancel");
      // How long until the legendary machine's Pokémon changes, at midnight, then the vouchers held
      expect(screen?.details?.[0]).toMatch(/ \d{2}:\d{2}:\d{2}$/);

      const presses = [
        Button.UP,
        Button.DOWN,
        Button.LEFT,
        Button.LEFT,
        Button.DOWN,
        Button.DOWN,
        Button.DOWN,
        Button.DOWN,
        Button.DOWN,
        Button.RIGHT,
        Button.RIGHT,
        Button.RIGHT,
        Button.UP,
        Button.UP,
        Button.LEFT,
        Button.UP,
        Button.UP,
        Button.UP,
        Button.UP,
      ];
      const pulls = new Set<string>();
      const machines = new Set<string>();
      for (const button of presses) {
        game.scene.ui.processInput(button);
        const shown = game.scene.ui.getScreenText();
        const drawn = drawnCursor(shown) ?? "";
        expect(drawn).toMatch(highlightedPull(handler));
        const drawnName = drawnMachine(shown) ?? "";
        expect(drawnName.length).toBeGreaterThan(2);
        expect(shownMachine(handler).startsWith(drawnName)).toBe(true);
        pulls.add(drawn);
        machines.add(shownMachine(handler));
      }
      expect(pulls.size).toBe(6);
      expect(machines.size).toBe(3);

      game.scene.ui.processInput(Button.CANCEL);
      await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.TITLE));
    });

    it("draws the pulled eggs in rows of five, as the summary lays them out, with no cursor", async () => {
      const handler = await openGacha();
      game.scene.gameData.voucherCounts[VoucherType.REGULAR] = 10;
      game.scene.gameData.eggs = [];

      const showSummary = vi.spyOn(handler, "showSummary");

      game.scene.ui.processInput(Button.DOWN);
      game.scene.ui.processInput(Button.ACTION);
      await vi.waitFor(() => expect(handler["summaryFinished"]).toBe(true));

      const screen = game.scene.ui.getScreenText();
      expect(screen?.groups).toEqual([{ count: 10, columns: 5 }]);
      expect(screen?.cursor).toBeUndefined();
      // The summary places the eggs it is given five a row, in that order
      const [pulled] = showSummary.mock.calls[0];
      expect(screen?.options).toEqual(pulled.map(egg => egg.getEggDescriptor()));

      game.scene.ui.processInput(Button.ACTION);
      await vi.waitFor(() => expect(handler["eggGachaOptionsContainer"].visible).toBe(true));
      game.scene.ui.processInput(Button.CANCEL);
      await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.TITLE));
    });
  });

  it("draws the egg list as the game's 11-wide grid, scrolled to the rows it shows", async () => {
    await game.runToTitle();
    game.scene.gameData.eggs = makeEggs(120);
    await game.scene.ui.setOverlayMode(UiMode.EGG_LIST);
    const handler = game.scene.ui.getHandler() as EggListUiHandler;

    const screen = game.scene.ui.getScreenText();
    expect(screen?.groups).toEqual([{ count: 120, columns: 11, shownRows: { first: 0, count: 9 } }]);
    expect(screen?.options).toEqual(game.scene.gameData.eggs.map(egg => egg.getEggDescriptor()));

    // Across a row and both of its wraps, down past the shown rows, the wrap to the top and back up to the short last row
    const presses = [
      Button.RIGHT,
      Button.LEFT,
      Button.LEFT,
      Button.RIGHT,
      ...new Array(10).fill(Button.DOWN),
      Button.DOWN,
      Button.DOWN,
      Button.UP,
      Button.LEFT,
      Button.RIGHT,
      Button.UP,
      Button.UP,
    ];
    const rowsSeen = new Set<number>();
    for (const button of presses) {
      game.scene.ui.processInput(button);
      const expected = handler["scrollGridHandler"].getItemOffset() + handler["cursor"];
      const shown = game.scene.ui.getScreenText();
      expect(drawnIndex(shown)).toBe(expected);
      expect(drawnCursor(shown)).toBe(game.scene.gameData.eggs[expected].getEggDescriptor());
      rowsSeen.add(Math.floor(expected / 11));
    }
    expect(rowsSeen).toContain(10);
    expect(rowsSeen).toContain(0);

    game.scene.ui.processInput(Button.CANCEL);
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.TITLE));
  });

  it("draws the hatch summary as the game's 11-wide grid of hatched Pokémon, scrolled to the rows it shows", async () => {
    settings.update("general", "eggSkipPreference", EggSkipPreference.ALWAYS);
    await game.classicMode.startBattle(SpeciesId.ABRA);
    game.scene.gameData.eggs = makeEggs(100);

    game.move.select(MoveId.FISSURE);
    // The summary waits for Cancel, so run on to the shop while the test presses keys there
    const toShop = game.phaseInterceptor.to("SelectModifierPhase");
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.EGG_HATCH_SUMMARY));
    const handler = game.scene.ui.getHandler() as EggSummaryUiHandler;

    const screen = game.scene.ui.getScreenText();
    expect(screen?.groups).toEqual([{ count: 100, columns: 11, shownRows: { first: 0, count: 9 } }]);
    // The page covers the whole screen: the field, the battle message box and the question it was left asking
    expect(game.scene.ui.fullScreen).toBe(true);
    game.scene.ui.getMessageHandler().showText("Go to the hatch summary?", { delay: 0 });
    expect(game.scene.ui.getScreenText()?.message).toBeUndefined();

    // The cursor image sits on the grid's cell: its column and on-screen row, plus the rows scrolled away
    const highlighted = (): number => {
      const { x, y } = handler["cursorObj"];
      return handler["scrollGridHandler"].getItemOffset() + Math.round((y - 10) / 18) * 11 + Math.round((x - 111) / 18);
    };
    const presses = [
      Button.LEFT,
      Button.RIGHT,
      Button.RIGHT,
      ...new Array(9).fill(Button.DOWN),
      Button.DOWN,
      Button.UP,
      Button.LEFT,
      Button.RIGHT,
    ];
    const rowsSeen = new Set<number>();
    const detailsSeen = new Set<string>();
    for (const button of presses) {
      game.scene.ui.processInput(button);
      const expected = highlighted();
      const shown = game.scene.ui.getScreenText();
      expect(drawnIndex(shown)).toBe(expected);
      expect(drawnCursor(shown)).toBe(handler["eggHatchData"][expected].pokemon.name);
      rowsSeen.add(Math.floor(expected / 11));
      // The info panel beside the grid follows the highlighted Pokémon: number, name and gender, candies, ability,
      // nature, IVs and egg moves, a line each
      const { pokemon } = handler["eggHatchData"][expected];
      expect(shown?.details?.[0]).toMatch(new RegExp(`^\\d{4} ${pokemon.species.name}( [♂♀])?`));
      expect(shown?.details).toContainEqual(expect.stringMatching(/^Candy Count ×\d+$/));
      expect(shown?.details).toContainEqual(expect.stringMatching(/^Ability:( \(\+\))? Ball Fetch$/));
      expect(shown?.details).toContainEqual(expect.stringMatching(/^Max\. HP \d+ .*· Speed \d+/));
      expect(shown?.details?.at(-1)).toMatch(/^Egg Moves: /);
      detailsSeen.add(JSON.stringify(shown?.details));
    }
    expect(detailsSeen.size).toBeGreaterThan(1);
    expect(rowsSeen).toContain(9);
    expect(rowsSeen).toContain(0);

    await vi.waitUntil(() => !handler["blockExit"]);
    game.scene.ui.processInput(Button.CANCEL);
    await toShop;
    await vi.waitUntil(() => game.scene.ui.mode === UiMode.MODIFIER_SELECT);
  });

  it("names what the hatch scene's info box shows once the Pokémon is out, and nothing before", async () => {
    await game.classicMode.startBattle(SpeciesId.ABRA);
    await game.scene.ui.setModeForceTransition(UiMode.EGG_HATCH_SCENE);
    const handler = game.scene.ui.getHandler() as EggHatchSceneUiHandler;
    const info = new PokemonInfoContainer();
    info.setup();
    info.setVisible(false);
    handler.eggHatchContainer.add(info);
    expect(game.scene.ui.getScreenText()?.details ?? []).toEqual([]);

    await info.show(game.field.getPlayerPokemon(), false, 1);

    const { details } = game.scene.ui.getScreenText() ?? {};
    expect(details).toContainEqual(expect.stringMatching(/^Ability: /));
    expect(details).toContainEqual(expect.stringMatching(/^Nature: /));
  });
});
