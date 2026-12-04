import { Button } from "#enums/buttons";
import { UiMode } from "#enums/ui-mode";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("UI - starting a new game from the title", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({
      type: Phaser.HEADLESS,
    });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  /** Press the arrows down to the option and select it */
  const choose = (option: string) => {
    const screen = game.scene.ui.getScreenText();
    const index = screen?.options?.indexOf(option) ?? -1;
    expect(index, `"${option}" in ${screen?.options}`).toBeGreaterThanOrEqual(0);
    while ((game.scene.ui.getScreenText()?.cursor ?? 0) < index) {
      game.scene.ui.processInput(Button.DOWN);
    }
    game.scene.ui.processInput(Button.ACTION);
  };

  it("leaves no title behind to come back when the save slot screen reverts before the first wave", async () => {
    await game.runToTitle();
    game.onNextPrompt("TitlePhase", UiMode.TITLE, () => {
      choose("New Game");
    });
    // The game mode menu opens over the title once its question is shown
    game.onNextPrompt("TitlePhase", UiMode.OPTION_SELECT, () => {
      choose("Classic");
    });
    await game.phaseInterceptor.to("SelectStarterPhase");
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.STARTER_SELECT));

    // The save slot screen after starter select reverts a mode as it saves, and its fade ends after the switch to
    // the message box for the first wave: a title left in the chain would come back then and take the keys the
    // first wave's tutorials wait for
    expect(await game.scene.ui.revertMode()).toBe(false);
    expect(game.scene.ui.mode).toBe(UiMode.STARTER_SELECT);
  });
});
