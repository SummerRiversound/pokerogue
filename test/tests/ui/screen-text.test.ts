import { AbilityId } from "#enums/ability-id";
import { Button } from "#enums/buttons";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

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

  it("describes a battle message on one line before it finishes typing out", async () => {
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    // The test harness replaces `UI#showText` with a logger, so talk to the message box directly
    await game.scene.ui.setMode(UiMode.MESSAGE);
    game.scene.ui.getMessageHandler().showText("Pikachu used\nTackle!");

    expect(game.scene.ui.getScreenText()).toEqual({ message: "Pikachu used Tackle!" });
  });
});
