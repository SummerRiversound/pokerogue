import { AbilityId } from "#enums/ability-id";
import { Button } from "#enums/buttons";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { GameManager } from "#test/framework/game-manager";
import type { ScreenText } from "#ui/ui-handler";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** The text of the highlighted option: the one the cursor indexes */
function drawnCursor(screen: ScreenText | undefined): string | undefined {
  return screen?.cursor === undefined ? undefined : screen.options?.[screen.cursor];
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

  it("describes a battle message on one line before it finishes typing out", async () => {
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    // The test harness replaces `UI#showText` with a logger, so talk to the message box directly
    await game.scene.ui.setMode(UiMode.MESSAGE);
    game.scene.ui.getMessageHandler().showText("Pikachu used\nTackle!");

    expect(game.scene.ui.getScreenText()).toEqual({ message: "Pikachu used Tackle!", typed: "" });
    // Let the box finish typing, so its timer does not run on into the next test
    await vi.waitFor(() => expect(game.scene.ui.getScreenText()).toEqual({ message: "Pikachu used Tackle!" }));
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
    // Let the box finish typing, so its timer does not run on into the next test
    await vi.waitFor(() => expect(game.scene.ui.getScreenText()).toEqual({ message: "Pikachu used Tackle!" }));
  });
});
