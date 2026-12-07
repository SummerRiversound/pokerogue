import { getSessionDataLocalStorageKey } from "#app/account";
import { bypassLogin } from "#constants/app-constants";
import { AbilityId } from "#enums/ability-id";
import { BiomeId } from "#enums/biome-id";
import { Button } from "#enums/buttons";
import { Challenges } from "#enums/challenges";
import { GameModes } from "#enums/game-modes";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { TextStyle } from "#enums/text-style";
import { UiMode } from "#enums/ui-mode";
import { SelectBiomePhase } from "#phases/select-biome-phase";
import type { TitlePhase } from "#phases/title-phase";
import { GameManager } from "#test/framework/game-manager";
import type { BaseSettingsUiHandler } from "#ui/base-settings-ui-handler";
import type { GameChallengesUiHandler } from "#ui/challenges-select-ui-handler";
import { type SaveSlotSelectUiHandler, SaveSlotUiMode } from "#ui/save-slot-select-ui-handler";
import { getTextColor } from "#ui/text";
import type { ScreenText } from "#ui/ui-handler";
import { encrypt } from "#utils/data";
import i18next from "i18next";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { LOOKS, renderLook, stripAnsi } from "../../../scripts/terminal/looks";

/** Text as a pattern that matches only itself */
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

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

describe("UI - menu screen text", () => {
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

  /** Press each button and check the drawn cursor against what the game highlights after every press */
  const pressAndCheck = (presses: Button[], check: (drawn: string | undefined) => void): string[] =>
    presses.map(button => {
      game.scene.ui.processInput(button);
      const drawn = drawnCursor(game.scene.ui.getScreenText());
      // Drawn whole at 80 columns, not cut short
      expect(drawn).not.toMatch(/…$/);
      check(drawn);
      return drawn ?? "";
    });

  it("draws only the rows an option list's box shows while it scrolls, the cursor where the arrows move it", async () => {
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    const options = Array.from({ length: 12 }, (_, i) => ({ label: `Choice ${i}`, handler: () => true }));
    await game.scene.ui.setMode(UiMode.OPTION_SELECT, { options, maxOptions: 5 });
    const handler = game.scene.ui.getHandler() as any;

    let scrolled = false;
    for (const button of [...new Array(8).fill(Button.DOWN), ...new Array(4).fill(Button.UP)]) {
      game.scene.ui.processInput(button);
      const screen = game.scene.ui.getScreenText();
      const first: number = handler.scrollCursor;
      expect(screen?.groups).toEqual([{ count: 12, columns: 1, shownRows: { first, count: 5 } }]);
      // What the game highlights: the cursor counted within its box, from the box's first row
      expect(drawnCursor(screen)).toBe(`Choice ${first + handler.cursor}`);
      scrolled ||= first > 0;
    }
    expect(scrolled).toBe(true);
    game.scene.ui.processInput(Button.CANCEL);
  });

  it("draws the settings as a scrolling list of rows, each with its values and the chosen one marked", async () => {
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    await game.scene.ui.setOverlayMode(UiMode.SETTINGS_GENERAL);
    const handler = game.scene.ui.getHandler() as BaseSettingsUiHandler;
    const rows = handler["uiItems"].length;
    const shown = handler["rowsToDisplay"];

    const screen = game.scene.ui.getScreenText();
    expect(screen?.groups).toEqual([{ count: rows, columns: 1, shownRows: { first: 0, count: shown } }]);
    // The tabs along the top, the open one in brackets, between the keys the game's icons show for the previous
    // and next tab
    expect(screen?.message).toMatch(/^F ‹ \[General\] · Display · Audio.* › R$/);

    // What the game highlights: the row its cursor fields point at, and that row's value drawn in the chosen colour
    const selectedColor = getTextColor(TextStyle.SETTINGS_SELECTED);
    const check = (drawn: string | undefined) => {
      const row = handler.getCursor() + handler["scrollCursor"];
      const label = handler["settingLabels"][row];
      // The stand-in text keeps the colour it was given
      const chosen = handler["optionValueLabels"][row].filter(
        value => (value as unknown as { color?: string }).color === selectedColor,
      );
      expect(label.visible).toBe(true);
      expect(chosen).toHaveLength(1);
      expect(drawn).toMatch(new RegExp(`^${literal(label.text)}: (.* )?\\[${literal(chosen[0].text)}\\]`));
    };
    // Down past the shown rows so the list scrolls, Up past the top so it wraps to the bottom, Down back
    // round to the top, then Right and Left to change the first setting and put it back
    const presses = [
      ...new Array(shown + 1).fill(Button.DOWN),
      ...new Array(shown + 2).fill(Button.UP),
      Button.DOWN,
      Button.RIGHT,
      Button.LEFT,
    ];
    const seen = pressAndCheck(presses, check);
    expect(new Set(seen.map(text => text.split(":")[0])).size).toBeGreaterThan(shown);

    game.scene.ui.processInput(Button.CANCEL);
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.COMMAND));
  });

  it("draws the challenges as a scrolling list of rows with their values, then Start below", async () => {
    await game.runToTitle();
    game.onNextPrompt("TitlePhase", UiMode.TITLE, () => {
      const titlePhase = game.scene.phaseManager.getCurrentPhase() as TitlePhase;
      titlePhase["gameMode"] = GameModes.CHALLENGE;
      titlePhase.end();
    });
    // The interceptor never hands back control while this phase waits for input, so start it by hand
    await game.phaseInterceptor.to("SelectChallengePhase", false);
    game.scene.phaseManager.getCurrentPhase().start();
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.CHALLENGE_SELECT));
    const handler = game.scene.ui.getHandler() as GameChallengesUiHandler;
    const challenges = handler["getFilteredChallenges"]();

    const screen = game.scene.ui.getScreenText();
    expect(screen?.groups).toEqual([
      { count: challenges.length, columns: 1, shownRows: { first: 0, count: 6 } },
      { count: 1, columns: 1 },
    ]);
    expect(screen?.message).toMatch(/^F ‹ \[.+\]( · .+)+ › R$/);

    // What the game highlights: Start when its cursor is shown, else the challenge row its cursor fields point at
    const check = (drawn: string | undefined) => {
      if (handler["startCursor"].visible) {
        expect(drawn).toBe(handler["startText"].text);
        return;
      }
      const challenge = challenges[handler.getCursor() + handler["scrollCursor"]];
      expect(drawn).toMatch(new RegExp(`^${literal(challenge.name)}: `));
    };
    // With nothing chosen Up wraps round the list; Right then sets a challenge, which opens the way to Start
    // from both ends of the list
    const presses = [
      Button.UP,
      Button.DOWN,
      Button.RIGHT,
      Button.LEFT,
      Button.RIGHT,
      Button.DOWN,
      Button.UP,
      Button.UP,
      Button.DOWN,
      Button.DOWN,
      Button.UP,
      Button.UP,
      ...new Array(challenges.length).fill(Button.DOWN),
      Button.UP,
    ];
    const seen = pressAndCheck(presses, check);
    expect(seen).toContain(handler["startText"].text);
    expect(seen.some(text => /‹/.test(text))).toBe(true);

    // The single type, on its own tab: unset, the game shows the unknown type's icon, worded as other challenges
    // word off rather than by the unknown type's untranslated name
    for (
      let tab = 0;
      !handler["getFilteredChallenges"]().some(c => c.id === Challenges.SINGLE_TYPE) && tab < 4;
      tab++
    ) {
      game.scene.ui.processInput(Button.CYCLE_SHINY);
    }
    const tabChallenges = handler["getFilteredChallenges"]();
    const singleType = tabChallenges.findIndex(c => c.id === Challenges.SINGLE_TYPE);
    expect(tabChallenges[singleType].value).toBe(0);
    expect(game.scene.ui.getScreenText()?.options?.[singleType]).toBe(
      `${tabChallenges[singleType].name}: ${i18next.t("settings:off")} ›`,
    );
  });

  it("draws the save slots as a list showing two slots at a time", async () => {
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    // Four saved runs with names of their own, and the last slot empty
    const session = game.scene.gameData.getSessionSaveData();
    for (let slot = 0; slot < 4; slot++) {
      const data = JSON.stringify({ ...session, name: `Run ${slot + 1}` });
      localStorage.setItem(getSessionDataLocalStorageKey(slot), encrypt(data, bypassLogin));
    }
    await game.scene.ui.setOverlayMode(UiMode.SAVE_SLOT, SaveSlotUiMode.LOAD, () => game.scene.ui.revertMode());
    const handler = game.scene.ui.getHandler() as SaveSlotSelectUiHandler;
    await vi.waitFor(() => expect(handler["sessionSlots"].every(slot => slot.hasData !== undefined)).toBe(true));

    expect(game.scene.ui.getScreenText()?.groups).toEqual([
      { count: 5, columns: 1, shownRows: { first: 0, count: 2 } },
    ]);

    // What the game highlights: the slot its cursor fields point at, read from that slot's own name or label
    const check = (drawn: string | undefined) => {
      const index = handler.getCursor() + handler["scrollCursor"];
      expect(drawn).toMatch(index < 4 ? new RegExp(`^Run ${index + 1} · `) : /^Empty$/);
      // A saved run's arrow says Right opens its details; an empty slot has none
      expect(drawn?.endsWith(" ›")).toBe(index < 4);
      // The date and play time of a saved run follow beside the list, then the party its icons show
      const details = game.scene.ui.getScreenText()?.details ?? [];
      if (index < 4) {
        expect(details[2]).toMatch(/^Pikachu Lv\.? ?\d+$/);
      } else {
        expect(details).toEqual([]);
      }
    };
    // Down to the bottom so the list scrolls, past it to wrap to the top, then Up past the top to wrap back
    const seen = pressAndCheck([...new Array(5).fill(Button.DOWN), Button.UP, Button.UP, Button.UP], check);
    expect(new Set(seen).size).toBe(5);

    for (let slot = 0; slot < 4; slot++) {
      localStorage.removeItem(getSessionDataLocalStorageKey(slot));
    }
    game.scene.ui.processInput(Button.CANCEL);
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.COMMAND));
  });

  it("stops describing the save slots once a slot is picked, while the game fades them out", async () => {
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    localStorage.removeItem(getSessionDataLocalStorageKey(0));
    await game.scene.ui.setOverlayMode(UiMode.SAVE_SLOT, SaveSlotUiMode.SAVE, () => {});
    const handler = game.scene.ui.getHandler() as SaveSlotSelectUiHandler;
    await vi.waitFor(() => expect(handler["sessionSlots"].every(slot => slot.hasData !== undefined)).toBe(true));
    expect(game.scene.ui.getScreenText()?.options).toHaveLength(5);

    // The empty first slot saves at once; the list is left before the fade ends and the next screen opens
    game.scene.ui.processInput(Button.ACTION);
    expect(game.scene.ui.mode).toBe(UiMode.SAVE_SLOT);
    expect(game.scene.ui.getScreenText()?.options ?? []).toEqual([]);
    expect(game.scene.ui.getScreenText()?.blocksCancel).toBe(true);
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.MESSAGE));
  });

  it("heads the Map's biome choice with the Map's own words and says it cannot be left", async () => {
    game.override.startingBiome(BiomeId.PLAINS).startingModifier([{ name: "MAP" }]);
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    // The battle's last message stays in its box while the game asks where to go
    game.scene.ui.showText("Last battle message", { delay: 0 });
    new SelectBiomePhase().start();
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.OPTION_SELECT));

    const screen = game.scene.ui.getScreenText();
    expect(screen?.options).toEqual(["Grassy Field", "Metropolis", "Lake"]);
    expect(screen?.message).toBe("Map: Allows you to choose your destination at a crossroads.");
    expect(screen?.blocksCancel).toBe(true);
    // The game ignores the cancel button there
    game.scene.ui.processInput(Button.CANCEL);
    expect(game.scene.ui.mode).toBe(UiMode.OPTION_SELECT);
  });

  it("lets an option list that takes the cancel button be left", async () => {
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    const options = [{ label: "Choice", handler: () => true }];
    await game.scene.ui.setMode(UiMode.OPTION_SELECT, { options });
    expect(game.scene.ui.getScreenText()?.blocksCancel).toBeUndefined();
    game.scene.ui.processInput(Button.CANCEL);
  });
});
