import { AbilityId } from "#enums/ability-id";
import { Button } from "#enums/buttons";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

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
    });
  });

  it("describes the move menu with each move's PP and empty slots", async () => {
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    game.scene.ui.processInput(Button.ACTION);
    game.scene.ui.processInput(Button.RIGHT);

    expect(game.scene.ui.getScreenText()).toEqual({
      options: ["Tackle PP 35/35", "Growl PP 40/40", "-", "-"],
      cursor: 1,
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

    expect(game.scene.ui.getScreenText()).toEqual({ message: "Pikachu used Tackle!" });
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

    const { options = [], cursor = -1 } = game.scene.ui.getScreenText() ?? {};
    const rewards = ["Rare Candy", "Lure", "Leftovers"].map(name => options.indexOf(name));
    expect(rewards).not.toContain(-1);
    expect(rewards).toEqual([...rewards].sort((a, b) => a - b));
    expect(options[cursor]).toBe("Rare Candy");

    game.scene.ui.processInput(Button.RIGHT);
    const moved = game.scene.ui.getScreenText();
    expect(moved?.options?.[moved.cursor ?? -1]).toBe("Lure");
  });
});
