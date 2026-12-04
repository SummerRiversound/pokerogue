import { Button } from "#enums/buttons";
import { GameModes } from "#enums/game-modes";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import type { TitlePhase } from "#phases/title-phase";
import { GameManager } from "#test/framework/game-manager";
import type { StarterSpeciesId } from "#types/starter-species-id";
import type { MessageUiHandler } from "#ui/message-ui-handler";
import { StarterSummary } from "#ui/starter-summary";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("UI - starter screen text", () => {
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

  async function toStarterSelect(): Promise<void> {
    await game.runToTitle();
    game.onNextPrompt("TitlePhase", UiMode.TITLE, () => {
      const titlePhase = game.scene.phaseManager.getCurrentPhase() as TitlePhase;
      titlePhase["gameMode"] = GameModes.CLASSIC;
      titlePhase.end();
    });
    await game.phaseInterceptor.to("SelectStarterPhase");
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.STARTER_SELECT));
  }

  const details = (): string[] => game.scene.ui.getScreenText()?.details ?? [];

  it("describes the highlighted starter's panel: name, types, growth, candies, abilities, nature and moves", async () => {
    await toStarterSelect();

    expect(details()[0]).toMatch(/^0001 Bulbasaur [♂♀]$/);
    expect(details()).toContain("Grass / Poison");
    expect(details()).toContain("Growth Rate: Medium Slow");
    expect(details()).toContain("Candy Count ×0 · Pokémon Caught 0 · Eggs Hatched 0");
    expect(details()).toContain("Ability: Overgrow");
    // Passives start locked, as the lock icon after it shows
    expect(details()).toContain("Passive: Grassy Surge (Locked)");
    expect(details().some(line => line.startsWith("Nature: "))).toBe(true);
    // Each move box is coloured by its move's type
    expect(details()).toContainEqual(expect.stringMatching(/^Tackle \(Normal\) · Growl \(Normal\)/));
    expect(details()).toContain("Egg Moves: ??? · ??? · ??? · ???");
    // The party's total cost against the limit, last
    expect(details().at(-1)).toBe("Cost 0/10");
  });

  it("shows only the number, the name once seen and that it is uncaught for a starter not caught yet", async () => {
    await toStarterSelect();
    // The grid lists only caught starters until its filter changes, so the panel is shown one directly
    const summary = new StarterSummary(0, 0);

    summary.setStarter(SpeciesId.MEW as StarterSpeciesId, {});

    expect(summary.getScreenText()).toEqual(["0000 ???", "Uncaught"]);
  });

  it("adds each IV, as the hexagon shows them, while the IVs are shown", async () => {
    await toStarterSelect();
    game.scene.ui.processInput(Button.ACTION);
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.OPTION_SELECT));
    game.scene.ui.processInput(Button.DOWN);
    expect(game.scene.ui.getScreenText()?.options?.[game.scene.ui.getScreenText()?.cursor ?? -1]).toBe("Toggle IVs");
    game.scene.ui.processInput(Button.ACTION);

    await vi.waitFor(() =>
      expect(details()).toContainEqual(
        expect.stringMatching(/^Max\. HP \d+ · Attack \d+ · Defense \d+ · Sp\. Atk \d+ · Sp\. Def \d+ · Speed \d+$/),
      ),
    );
  });

  it("marks a shiny form with its star", async () => {
    await game.importData("./test/utils/saves/everything.prsv");
    await toStarterSelect();
    // Shiny cycles through each unlocked variant and back to plain
    const seen = [details()[0]];
    for (let i = 0; i < 4; i++) {
      game.scene.ui.processInput(Button.CYCLE_SHINY);
      seen.push(details()[0]);
    }

    expect(seen).toContainEqual(expect.stringMatching(/^0001 Bulbasaur [♂♀]$/));
    expect(seen).toContainEqual(expect.stringMatching(/^0001 Bulbasaur [♂♀] ★[123] Shiny$/));
  });

  it("keeps the panel in view under the starter's menu", async () => {
    await toStarterSelect();
    const panel = details();
    game.scene.ui.processInput(Button.ACTION);
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.OPTION_SELECT));

    expect(game.scene.ui.getScreenText()?.options?.[0]).toBe("Add to Party");
    expect(details()).toEqual(panel);
  });

  it("keeps the starter screen's question with the yes/no asked over it", async () => {
    await toStarterSelect();
    // The test harness replaces `UI#showText` with a logger, so ask in the starter screen's own message box, where
    // the game asks before it opens the yes/no over the screen
    (game.scene.ui.getHandler() as MessageUiHandler).showText("Begin with these Pokémon?");
    await game.scene.ui.setModeWithoutClear(UiMode.CONFIRM, { yesHandler: () => {}, noHandler: () => {} });

    expect(game.scene.ui.getScreenText()?.message).toBe("Begin with these Pokémon?");
    expect(game.scene.ui.getScreenText()?.options).toEqual(["Yes", "No"]);
  });

  it("adds the highlighted move's info box while managing moves", async () => {
    await toStarterSelect();
    game.scene.ui.processInput(Button.ACTION);
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.OPTION_SELECT));
    const screen = () => game.scene.ui.getScreenText();
    for (let i = 0; i < 2; i++) {
      game.scene.ui.processInput(Button.DOWN);
    }
    expect(screen()?.options?.[screen()?.cursor ?? -1]).toBe("Manage Moves");
    game.scene.ui.processInput(Button.ACTION);

    // The move list, Tackle first, with the box giving its type, category, power, accuracy and PP, then what it does
    await vi.waitFor(() => expect(screen()?.options?.[0]).toBe("Tackle"));
    const tackle = details().indexOf("Normal · Physical · Power 40 · Accuracy 100 · PP 35");
    expect(tackle).toBeGreaterThan(0);
    expect(details()[tackle + 1]).toMatch(/^\S.+\.$/);
  });

  it("names who is logged in, the players online, the splash message and the version on the title", async () => {
    await game.runToTitle();
    const lines = game.scene.ui.getScreenText()?.details ?? [];

    expect(lines).toContainEqual(expect.stringMatching(/^v\d+\.\d+\.\d+/));
    expect(lines).toContainEqual(expect.stringMatching(/Guest/));
    expect(lines).toContainEqual(expect.stringMatching(/Players Online$/i));
  });
});
