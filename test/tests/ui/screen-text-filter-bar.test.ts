import { speciesDataRegistry } from "#app/global-species-data-registry";
import { AbilityId } from "#enums/ability-id";
import { Button } from "#enums/buttons";
import { DropDownColumn } from "#enums/drop-down-column";
import { GameModes } from "#enums/game-modes";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import type { TitlePhase } from "#phases/title-phase";
import { GameManager } from "#test/framework/game-manager";
import { type DropDown, type DropDownOption, DropDownState, DropDownType, SortDirection } from "#ui/dropdown";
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

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The mark the game's toggle icon stands for: its colour, or for a sort option the way it points */
function stateMark(dropDown: DropDown, option: DropDownOption): string {
  if (dropDown.dropDownType === DropDownType.SINGLE) {
    if (option.state !== DropDownState.ON) {
      return "[ ]";
    }
    return option.dir === SortDirection.ASC ? "[^]" : "[v]";
  }
  const marks: Record<DropDownState, string> = {
    [DropDownState.ON]: "[x]",
    [DropDownState.OFF]: "[ ]",
    [DropDownState.EXCLUDE]: "[-]",
    [DropDownState.UNLOCKABLE]: "[~]",
    [DropDownState.ONE]: "[1]",
    [DropDownState.TWO]: "[2]",
  };
  return marks[option.state];
}

describe("UI - screen text of the starter screen's filter bar", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let handler: StarterSelectUiHandler;

  beforeAll(() => {
    phaserGame = new Phaser.Game({
      type: Phaser.HEADLESS,
    });
  });

  beforeEach(async () => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .ability(AbilityId.BALL_FETCH)
      .moveset([MoveId.TACKLE, MoveId.GROWL])
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH);
    await game.importData("./test/utils/saves/everything.prsv");
    await game.runToTitle();
    game.onNextPrompt("TitlePhase", UiMode.TITLE, () => {
      const titlePhase = game.scene.phaseManager.getCurrentPhase() as TitlePhase;
      titlePhase["gameMode"] = GameModes.CLASSIC;
      titlePhase.end();
    });
    await game.phaseInterceptor.to("SelectStarterPhase");
    handler = game.scene.ui.getHandler() as StarterSelectUiHandler;
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.STARTER_SELECT));
  });

  /** The dropdown under the filter bar's cursor, if it is open */
  const openDropDown = (): DropDown | undefined => {
    const bar = handler["filterBar"];
    return bar.openDropDown ? bar.getFilter(bar.getColumn(handler["filterBarCursor"])) : undefined;
  };

  /** What the game highlights, read from its own cursor fields and cursor images */
  const highlighted = (): string => {
    const bar = handler["filterBar"];
    if (handler["filterMode"]) {
      expect(bar.cursorObj.visible).toBe(true);
      const dropDown = openDropDown();
      if (dropDown?.["cursorObj"].visible) {
        const option = dropDown.options[dropDown.cursor];
        return `${stateMark(dropDown, option)} ${option.text.text}`;
      }
      return bar["labels"][handler["filterBarCursor"]].text;
    }
    expect(bar.cursorObj.visible).toBe(false);
    if (handler["randomCursorObj"].visible) {
      return "Random";
    }
    if (handler["startCursorObj"].visible) {
      return "Start";
    }
    const index = handler["scrollCursor"] * 9 + handler.getCursor();
    return speciesDataRegistry.getSpecies(handler["filteredStarterIds"][index]).name;
  };

  const press = (button: Button) => {
    game.scene.ui.processInput(button);
    expect(drawnCursor(game.scene.ui.getScreenText())).toMatch(new RegExp(`^${escapeRegExp(highlighted())}( \\d+)?$`));
  };

  it("describes the filter bar as one row above the starter grid and the column beside it", () => {
    press(Button.UP);
    expect(handler["filterMode"]).toBe(true);

    const screen = game.scene.ui.getScreenText();
    const numFilters = handler["filterBar"].numFilters;
    const starters = handler["filteredStarterIds"].length;
    expect(screen?.options?.slice(0, numFilters)).toEqual(["Gen", "Type", "Caught", "Unlocks", "Misc", "Sort"]);
    const rows = Math.min(9, Math.ceil(starters / 9));
    expect(screen?.options?.slice(-rows)).toEqual(["Random", ...new Array(rows - 2).fill(""), "Start"]);
    expect(screen?.groups).toEqual([
      { count: numFilters, columns: numFilters },
      { count: starters, columns: 9, shownRows: { first: handler["scrollCursor"], count: 9 } },
      { count: rows, columns: 1, beside: true },
    ]);

    press(Button.DOWN);
    expect(handler["filterMode"]).toBe(false);
  });

  it("draws the cursor along the filter bar and in an open dropdown, with each option's state", () => {
    // Into the bar from the grid's first row, then along it both ways past each end
    press(Button.UP);
    expect(handler["filterBarCursor"]).toBe(0);
    press(Button.LEFT);
    expect(handler["filterBarCursor"]).toBe(handler["filterBar"].numFilters - 1);
    press(Button.RIGHT);
    press(Button.RIGHT);
    press(Button.RIGHT);
    press(Button.LEFT);
    press(Button.LEFT);
    expect(handler["filterBarCursor"]).toBe(0);

    // Open the generation dropdown: its options are listed under the bar
    press(Button.ACTION);
    const dropDown = openDropDown();
    expect(dropDown).toBe(handler["filterBar"].getFilter(DropDownColumn.GEN));
    const screen = game.scene.ui.getScreenText();
    expect(screen?.groups?.[1]).toEqual({ count: dropDown?.options.length, columns: 1 });

    // Down the list and back up past its top, which wraps to the bottom
    press(Button.DOWN);
    press(Button.DOWN);
    press(Button.UP);
    press(Button.UP);
    press(Button.UP);
    expect(dropDown?.cursor).toBe((dropDown?.options.length ?? 0) - 1);
    press(Button.DOWN);
    press(Button.DOWN);
    expect(dropDown?.cursor).toBe(1);

    // Space toggles the option under the cursor, and its mark follows
    const before = drawnCursor(game.scene.ui.getScreenText());
    expect(before).toMatch(/^\[ \] /);
    press(Button.ACTION);
    const after = drawnCursor(game.scene.ui.getScreenText());
    expect(after).toMatch(/^\[x\] /);
    expect(after?.slice(4)).toBe(before?.slice(4));

    // Close it, clear the filter, and go back down into the grid
    press(Button.CANCEL);
    expect(handler["filterBar"].openDropDown).toBe(false);
    press(Button.CANCEL);
    expect(handler["filterBar"].getFilter(DropDownColumn.GEN).hasDefaultValues()).toBe(true);
    press(Button.DOWN);
    expect(handler["filterMode"]).toBe(false);
  });

  it("marks the sort option's direction, which Space flips", () => {
    press(Button.UP);
    press(Button.LEFT);
    press(Button.ACTION);
    const dropDown = openDropDown();
    expect(dropDown?.dropDownType).toBe(DropDownType.SINGLE);
    expect(drawnCursor(game.scene.ui.getScreenText())).toMatch(/^\[\^\] /);

    press(Button.ACTION);
    expect(drawnCursor(game.scene.ui.getScreenText())).toMatch(/^\[v\] /);
    press(Button.DOWN);
    expect(drawnCursor(game.scene.ui.getScreenText())).toMatch(/^\[ \] /);
    press(Button.UP);
    press(Button.ACTION);
    expect(drawnCursor(game.scene.ui.getScreenText())).toMatch(/^\[\^\] /);

    press(Button.CANCEL);
    press(Button.DOWN);
    expect(handler["filterMode"]).toBe(false);
  });
});
