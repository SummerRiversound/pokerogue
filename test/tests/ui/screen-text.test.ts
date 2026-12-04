import { speciesDataRegistry } from "#app/global-species-data-registry";
import { AbilityId } from "#enums/ability-id";
import { Button } from "#enums/buttons";
import { GameModes } from "#enums/game-modes";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import type { TitlePhase } from "#phases/title-phase";
import { GameManager } from "#test/framework/game-manager";
import type { ModifierSelectUiHandler } from "#ui/modifier-select-ui-handler";
import type { StarterSelectUiHandler } from "#ui/starter-select-ui-handler";
import type { ScreenText } from "#ui/ui-handler";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { LOOKS, renderLook, stripAnsi } from "../../../scripts/terminal/looks";

const labels = { title: "", battle: "", log: "", message: "", actions: "", you: "", foe: "", next: "" };

/**
 * Draw the screen in every look, 80 columns wide, and read back the highlighted option's text: the last
 * one marked ▶ (or ›, the full text a cut grid cell is followed by).
 */
function drawnCursor(screen: ScreenText | undefined): string | undefined {
  const drawn = LOOKS.map(look => {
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
    const marked = stripAnsi(renderLook(look, frame, labels, 80)).match(/[▶❯›] ?\S+(?: \S+)*/g);
    return marked?.at(-1)?.replace(/^[▶❯›] ?/, "");
  });
  expect(new Set(drawn).size).toBe(1);
  return drawn[0];
}

describe("UI - screen text", () => {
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
      .moveset([MoveId.TACKLE, MoveId.GROWL])
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH);
  });

  it("describes the command menu with its prompt, options and cursor", async () => {
    await game.classicMode.startBattle(SpeciesId.PIKACHU);

    expect(game.scene.ui.getScreenText()).toEqual({
      message: "What will Pikachu do?",
      options: ["Fight", "Ball", "Pokémon", "Run"],
      cursor: 0,
      groups: [{ count: 4, columns: 2 }],
    });
  });

  it("draws the command menu's cursor where the game's arrows put it in its two-by-two box", async () => {
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    const commands = ["Fight", "Ball", "Pokémon", "Run"];
    for (const button of [Button.RIGHT, Button.DOWN, Button.LEFT, Button.UP]) {
      game.scene.ui.processInput(button);
      expect(drawnCursor(game.scene.ui.getScreenText())).toBe(commands[game.scene.ui.getHandler().getCursor()]);
    }
  });

  it("describes the move menu with each move's PP and empty slots", async () => {
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    game.scene.ui.processInput(Button.ACTION);
    game.scene.ui.processInput(Button.RIGHT);

    // The highlighted move's info is in the details (see the battle screen tests)
    expect(game.scene.ui.getScreenText()).toMatchObject({
      options: ["Tackle PP 35/35", "Growl PP 40/40", "-", "-"],
      cursor: 1,
      groups: [{ count: 4, columns: 2 }],
    });

    // Leaving the move menu open crashes the next test's scene reset, which clears it outside a `CommandPhase`
    game.scene.ui.processInput(Button.CANCEL);
  });

  it("describes the ball menu with each ball's count and the cancel option", async () => {
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    game.scene.ui.processInput(Button.RIGHT);
    game.scene.ui.processInput(Button.ACTION);
    // The ball menu remembers its cursor between battles, so start from wherever it is
    const before = game.scene.ui.getScreenText()?.cursor ?? -1;
    game.scene.ui.processInput(Button.DOWN);

    expect(game.scene.ui.getScreenText()).toEqual({
      message: "What will Pikachu do?",
      options: ["Poké Ball ×5", "Great Ball ×0", "Ultra Ball ×0", "Rogue Ball ×0", "Master Ball ×0", "Cancel"],
      cursor: (before + 1) % 6,
    });

    game.scene.ui.processInput(Button.CANCEL);
  });

  it("describes the filter bar, the starter grid under it and the Random/Start column beside it, as on screen", async () => {
    await game.runToTitle();
    game.onNextPrompt("TitlePhase", UiMode.TITLE, () => {
      const titlePhase = game.scene.phaseManager.getCurrentPhase() as TitlePhase;
      titlePhase["gameMode"] = GameModes.CLASSIC;
      titlePhase.end();
    });
    await game.phaseInterceptor.to("SelectStarterPhase");
    const handler = game.scene.ui.getHandler() as StarterSelectUiHandler;
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.STARTER_SELECT));

    const first = game.scene.ui.getScreenText();
    const filters = handler["filterBar"].numFilters;
    const starters = handler["filteredStarterIds"].length;
    const starterId = handler["filteredStarterIds"][(first?.cursor ?? -1) - filters];
    expect(first?.options?.[first.cursor ?? -1]).toMatch(
      new RegExp(`^${speciesDataRegistry.getSpecies(starterId).name} `),
    );
    // With no party yet, Random sits level with the grid's first row and Start with its last, gaps between
    const rows = Math.min(9, Math.ceil(starters / 9));
    expect(first?.options?.slice(-rows)).toEqual(["Random", ...new Array(rows - 2).fill(""), "Start"]);
    expect(first?.groups).toEqual([
      { count: filters, columns: filters },
      { count: starters, columns: 9, shownRows: { first: 0, count: 9 } },
      { count: rows, columns: 1, beside: true },
    ]);

    game.scene.ui.processInput(Button.RIGHT);
    expect(game.scene.ui.getScreenText()?.cursor).toBe((first?.cursor ?? -1) + 1);
  });

  it("draws the starter screen's cursor where the game's arrows put it, in the grid and beside it", async () => {
    // A save with every starter caught, so the grid has more rows than it shows at once
    await game.importData("./test/utils/saves/everything.prsv");
    await game.runToTitle();
    game.onNextPrompt("TitlePhase", UiMode.TITLE, () => {
      const titlePhase = game.scene.phaseManager.getCurrentPhase() as TitlePhase;
      titlePhase["gameMode"] = GameModes.CLASSIC;
      titlePhase.end();
    });
    await game.phaseInterceptor.to("SelectStarterPhase");
    const handler = game.scene.ui.getHandler() as StarterSelectUiHandler;
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.STARTER_SELECT));

    // What the game highlights, read from its own cursor images
    const highlighted = (): string => {
      if (handler["randomCursorObj"].visible) {
        return "Random";
      }
      if (handler["startCursorObj"].visible) {
        return "Start";
      }
      const index = handler["scrollCursor"] * 9 + handler.getCursor();
      return speciesDataRegistry.getSpecies(handler["filteredStarterIds"][index]).name;
    };
    // Right along the first row and off its end onto Random, back into the grid, then down past the
    // ninth row so the grid scrolls, and across
    const presses = [...new Array(9).fill(Button.RIGHT), Button.LEFT, ...new Array(10).fill(Button.DOWN), Button.LEFT];
    for (const button of presses) {
      game.scene.ui.processInput(button);
      // A starter not caught yet is drawn as a silhouette, `-`
      expect(drawnCursor(game.scene.ui.getScreenText())).toMatch(new RegExp(`^(${highlighted()}( \\d+)?|-)$`));
    }
    expect(handler["scrollCursor"]).toBeGreaterThan(0);
  });

  it("describes the party as each member's row then Cancel, and a member's menu once one is picked", async () => {
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    game.scene.ui.processInput(Button.DOWN);
    game.scene.ui.processInput(Button.ACTION);
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.PARTY));

    const party = game.scene.ui.getScreenText();
    expect(party?.message).toBe("Choose a Pokémon.");
    expect(party?.options?.[party.cursor ?? -1]).toMatch(/^Pikachu /);
    expect(party?.options?.at(-1)).toBe("Cancel");

    game.scene.ui.processInput(Button.ACTION);
    const menu = game.scene.ui.getScreenText();
    expect(menu?.message).toBe("Do what with this Pokémon?");
    expect(menu?.options).toContain("Summary");
    expect(menu?.options?.at(-1)).toBe("Cancel");
    game.scene.ui.processInput(Button.CANCEL);

    // Going back is asynchronous; finishing it inside the next test's scene reset crashes the command menu
    game.scene.ui.processInput(Button.CANCEL);
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.COMMAND));
  });

  it("describes an option menu such as the yes/no dialog with every option and the cursor", async () => {
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    await game.scene.ui.setMode(UiMode.CONFIRM, { yesHandler: () => {}, noHandler: () => {} });
    game.scene.ui.processInput(Button.DOWN);

    expect(game.scene.ui.getScreenText()).toEqual({ options: ["Yes", "No"], cursor: 1 });
  });

  it("describes a battle message on one line before it finishes typing out", async () => {
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    // The test harness replaces `UI#showText` with a logger, so talk to the message box directly
    await game.scene.ui.setMode(UiMode.MESSAGE);
    game.scene.ui.getMessageHandler().showText("Pikachu used\nTackle!");

    expect(game.scene.ui.getScreenText()).toEqual({ message: "Pikachu used Tackle!", typed: "" });
  });

  it("says how much of a message the box has typed out so far, and nothing more once it is all shown", async () => {
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    await game.scene.ui.setMode(UiMode.MESSAGE);
    const text = "Pikachu used Tackle! ".repeat(20).trim();
    game.scene.ui.getMessageHandler().showText(text);

    await vi.waitFor(() => expect(game.scene.ui.getScreenText()?.typed?.length).toBeGreaterThan(0), { interval: 1 });
    const { message, typed = "" } = game.scene.ui.getScreenText() ?? {};
    expect(message).toBe(text);
    expect(typed.length).toBeLessThan(text.length);
    expect(text.startsWith(typed)).toBe(true);

    await vi.waitFor(() => expect(game.scene.ui.getScreenText()).toEqual({ message: text }));
  });

  it("gives the name plate of whoever speaks a dialogue line, and none once plain text replaces it", async () => {
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    await game.scene.ui.setMode(UiMode.MESSAGE);
    const handler = game.scene.ui.getMessageHandler();
    handler.showDialogue("Welcome!", () => {}, { name: "Tutorial" });
    expect(game.scene.ui.getScreenText()).toMatchObject({ message: "Welcome!", nameplate: "Tutorial" });

    handler.showText("Pikachu used Tackle!");
    expect(game.scene.ui.getScreenText()?.nameplate).toBeUndefined();
  });

  it("falls back to the visible text in reading order, with the cursor on the text of what the cursor image points at", async () => {
    // Rewards the wave 1 shop never sells, so each name appears once
    game.override.startingLevel(100).itemRewards([{ name: "RARE_CANDY" }, { name: "LURE" }, { name: "LEFTOVERS" }]);
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    game.move.select(MoveId.TACKLE);
    await game.doKillOpponents();
    await game.phaseInterceptor.to("SelectModifierPhase");
    const handler = game.scene.ui.getHandler();
    await vi.waitFor(() => expect(handler["awaitingActionInput"]).toBe(true));

    // The reward screen describes itself; ask for the fallback it would otherwise get
    const fallback = (): ScreenText => game.scene.ui["getVisibleText"]();
    const { options = [], cursor = -1 } = fallback();
    const rewards = ["Rare Candy", "Lure", "Leftovers"].map(name => options.indexOf(name));
    expect(rewards).not.toContain(-1);
    expect(rewards).toEqual([...rewards].sort((a, b) => a - b));
    expect(options[cursor]).toBe("Rare Candy");

    game.scene.ui.processInput(Button.RIGHT);
    const moved = fallback();
    expect(moved?.options?.[moved.cursor ?? -1]).toBe("Lure");
  });

  it("draws the reward screen's cursor where the game's arrows put it: shop rows, rewards, then buttons", async () => {
    // From wave 81 the shop sells more than one row holds
    game.override
      .startingWave(81)
      .disableTrainerWaves()
      .startingLevel(100)
      .itemRewards([{ name: "RARE_CANDY" }, { name: "LURE" }, { name: "LEFTOVERS" }]);
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    game.move.select(MoveId.TACKLE);
    await game.doKillOpponents();
    await game.phaseInterceptor.to("SelectModifierPhase");
    const handler = game.scene.ui.getHandler() as ModifierSelectUiHandler;
    await vi.waitFor(() => expect(handler["awaitingActionInput"]).toBe(true));

    const screen = game.scene.ui.getScreenText();
    const shopCount = handler.shopOptionsRows.flat().length;
    expect(handler.shopOptionsRows).toHaveLength(2);
    // Each shop row is a group of its own, then the rewards
    expect(screen?.groups?.map(group => group.count).slice(0, 3)).toEqual([
      ...handler.shopOptionsRows.map(row => row.length),
      3,
    ]);
    expect(screen?.options?.slice(shopCount, shopCount + 3)).toEqual(["Rare Candy", "Lure", "Leftovers"]);

    // What the game highlights, read from its own row and column
    const buttons = ["Reroll", "Manage Items", "Check Team", "Lock Rarities"];
    const highlighted = (): string => {
      const row = handler["rowCursor"];
      const column = handler.getCursor();
      if (row === 0) {
        return buttons[column];
      }
      const items = row === 1 ? handler.options : handler.shopOptionsRows.at(-(row - 1))!;
      return items[column].modifierTypeOption.type!.name;
    };
    for (const button of [Button.RIGHT, Button.UP, Button.LEFT, Button.UP, Button.UP, Button.RIGHT, Button.DOWN]) {
      game.scene.ui.processInput(button);
      // A shop item's cell carries its price after the name
      expect(drawnCursor(game.scene.ui.getScreenText())).toMatch(new RegExp(`^${highlighted()}( ₽[\\d,]+)?`));
    }
  });
});
