import { settings } from "#app/global-settings-manager";
import { Button } from "#enums/buttons";
import { DropDownColumn } from "#enums/drop-down-column";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { GameManager } from "#test/framework/game-manager";
import { type DropDown, type DropDownOption, DropDownState, DropDownType, SortDirection } from "#ui/dropdown";
import { PokedexPageUiHandler } from "#ui/pokedex-page-ui-handler";
import { PokedexUiHandler } from "#ui/pokedex-ui-handler";
import { describeTypeIcons, type ScreenText } from "#ui/ui-handler";
import { getRibbonKey } from "#utils/ribbon-utils";
import i18next from "i18next";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { LOOKS, renderLook } from "../../../scripts/terminal/looks";

/** A ▶, ❯ or › mark and the text after it, up to the next colour code */
const HIGHLIGHT = new RegExp(`[▶❯›] ?[^${"\u001b"}]*`, "g");

const labels = { title: "", battle: "", log: "", message: "", actions: "", you: "", foe: "", next: "" };

/**
 * Draw the screen in every look, 80 columns wide, and read back the highlighted option's text: the last
 * one marked ▶ (or ›, the full text a cut grid cell is followed by). The text ends where the highlight's colour
 * does, as a name that fills its grid cell runs into the next cell with one space between.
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
    const marked = renderLook(look, frame, labels, 80).match(HIGHLIGHT);
    return marked
      ?.at(-1)
      ?.replace(/^[▶❯›] ?/, "")
      .trimEnd();
  });
  expect(new Set(drawn).size).toBe(1);
  return drawn[0];
}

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

describe("UI - screen text of the Pokédex", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let handler: PokedexUiHandler;

  beforeAll(() => {
    phaserGame = new Phaser.Game({
      type: Phaser.HEADLESS,
    });
  });

  beforeEach(async () => {
    game = new GameManager(phaserGame);
    await game.importData("./test/utils/saves/everything.prsv");
    await game.runToTitle();
    await game.scene.ui.setOverlayMode(UiMode.POKEDEX);
    expect(game.scene.ui.getHandler()).toBeInstanceOf(PokedexUiHandler);
    handler = game.scene.ui.getHandler() as PokedexUiHandler;
    // Both move rows (and both ability rows) read the same in English; number them so the drawing tells them apart
    const rowLabels = handler["filterText"]["labels"];
    rowLabels.forEach((label, i) => label.setText(`${label.text.replace(/( \d)?:$/, "")} ${i}:`));
  });

  afterEach(() => {
    settings.update("display", "showMissingRibbons", false);
  });

  /** The dropdown under the filter bar's cursor, if it is open */
  const openDropDown = (): DropDown | undefined => {
    const bar = handler["filterBar"];
    return bar.openDropDown ? bar.getFilter(bar.getColumn(handler["filterBarCursor"])) : undefined;
  };

  /** What the game highlights, read from its own cursor fields and cursor images */
  const highlighted = (): string => {
    const bar = handler["filterBar"];
    const text = handler["filterText"];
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
    if (handler["filterTextMode"]) {
      expect(text.cursorObj.visible).toBe(true);
      const row = handler["filterTextCursor"];
      return `${text["labels"][row].text} ${text["selections"][row].text}`;
    }
    expect(text.cursorObj.visible).toBe(false);
    expect(handler.cursorObj.visible).toBe(true);
    // The on-screen box under the cursor image holds the species the game shows there
    return handler["pokemonContainers"][handler.getCursor()].species.name;
  };

  const press = (button: Button) => {
    game.scene.ui.processInput(button);
    expect(drawnCursor(game.scene.ui.getScreenText())).toBe(highlighted());
  };

  it("describes the filter bar above the scrolling grid, with the text filter rows beside it", () => {
    const screen = game.scene.ui.getScreenText();
    const numFilters = handler["filterBar"].numFilters;
    const pokemon = handler["filteredPokemonData"].length;
    expect(screen?.options?.slice(0, numFilters)).toEqual([
      "Gen",
      "Type",
      "Biome",
      "Caught",
      "Unlocks",
      "Misc",
      "Sort",
    ]);
    expect(screen?.options?.slice(numFilters, numFilters + 2)).toEqual(["Bulbasaur", "Ivysaur"]);
    expect(screen?.options?.slice(-5)).toEqual([
      "Name 0: ---",
      "Move 1: ---",
      "Move 2: ---",
      "Ability 3: ---",
      "Ability 4: ---",
    ]);
    expect(screen?.groups).toEqual([
      { count: numFilters, columns: numFilters },
      { count: pokemon, columns: 9, shownRows: { first: 0, count: 9 } },
      { count: 5, columns: 1, beside: true },
    ]);
  });

  it("draws the cursor through the grid, its scrolling, the text filter rows and the filter bar", () => {
    // Around the grid's top rows
    press(Button.RIGHT);
    press(Button.RIGHT);
    press(Button.DOWN);
    press(Button.DOWN);
    press(Button.LEFT);
    press(Button.LEFT);
    expect(handler.getCursor()).toBe(18);

    // Left off the left edge lands in the text filter rows, which Up and Down walk and wrap
    press(Button.LEFT);
    expect(handler["filterTextMode"]).toBe(true);
    // The layout draws text row r level with grid row r: from grid row 2 the cursor lands on text row 2
    expect(handler["filterTextCursor"]).toBe(2);
    const firstRow = handler["filterTextCursor"];
    for (let i = 0; i < 5; i++) {
      press(Button.UP);
    }
    press(Button.DOWN);
    press(Button.DOWN);
    expect(handler["filterTextCursor"]).toBe((firstRow + 2) % 5);
    while (handler["filterTextCursor"] !== 1) {
      press(Button.DOWN);
    }

    // Left from a text row goes to its grid row's right end, Right from there back to the rows,
    // and Right from a row to its grid row's left end
    press(Button.LEFT);
    expect(handler["filterTextMode"]).toBe(false);
    expect(handler.getCursor()).toBe(17);
    press(Button.RIGHT);
    expect(handler["filterTextMode"]).toBe(true);
    press(Button.RIGHT);
    expect(handler["filterTextMode"]).toBe(false);
    expect(handler.getCursor() % 9).toBe(0);

    // The grid's lower rows (5 to 8) all lead to the last text row, drawn level with row 4 and gaps below it
    for (let i = 0; i < 5; i++) {
      press(Button.DOWN);
    }
    expect(Math.floor(handler.getCursor() / 9)).toBe(6);
    press(Button.LEFT);
    expect(handler["filterTextCursor"]).toBe(4);
    press(Button.RIGHT);
    expect(handler["filterTextMode"]).toBe(false);

    // Down past the ninth row scrolls the grid
    for (let i = 0; i < 10; i++) {
      press(Button.DOWN);
    }
    expect(handler["scrollCursor"]).toBeGreaterThan(0);
    expect(game.scene.ui.getScreenText()?.groups?.[1].shownRows).toEqual({
      first: handler["scrollCursor"],
      count: 9,
    });
    press(Button.RIGHT);
    press(Button.LEFT);
    press(Button.LEFT);
    expect(handler["filterTextMode"]).toBe(true);
    press(Button.RIGHT);
    expect(handler["filterTextMode"]).toBe(false);

    // Up to the top row, then up again into the filter bar, along it both ways past each end
    for (let i = 0; i < 30 && !handler["filterMode"]; i++) {
      press(Button.UP);
    }
    expect(handler["filterMode"]).toBe(true);
    expect(handler["scrollCursor"]).toBe(0);
    while (handler["filterBarCursor"] !== 0) {
      press(Button.LEFT);
    }
    press(Button.LEFT);
    expect(handler["filterBarCursor"]).toBe(handler["filterBar"].numFilters - 1);
    press(Button.RIGHT);
    press(Button.RIGHT);
    expect(handler["filterBarCursor"]).toBe(1);

    // Down from the bar to the grid's top row, Up from the bar to its last row
    press(Button.DOWN);
    expect(handler["filterMode"]).toBe(false);
    expect(handler["scrollCursor"]).toBe(0);
    press(Button.UP);
    expect(handler["filterMode"]).toBe(true);
    press(Button.UP);
    expect(handler["filterMode"]).toBe(false);
    expect(handler["scrollCursor"]).toBeGreaterThan(0);
    press(Button.DOWN);
    expect(handler["scrollCursor"]).toBe(0);
  });

  it("lists an open filter's options under the bar, only the shown ones when it scrolls", () => {
    press(Button.UP);
    press(Button.ACTION);
    const gen = openDropDown();
    expect(gen).toBe(handler["filterBar"].getFilter(DropDownColumn.GEN));
    expect(game.scene.ui.getScreenText()?.groups?.[1]).toEqual({ count: gen?.options.length, columns: 1 });
    press(Button.DOWN);
    press(Button.DOWN);
    press(Button.UP);
    press(Button.UP);
    press(Button.UP);
    expect(gen?.cursor).toBe((gen?.options.length ?? 0) - 1);
    press(Button.DOWN);
    press(Button.DOWN);
    // Space toggles the option under the cursor, and its mark follows
    const before = drawnCursor(game.scene.ui.getScreenText());
    press(Button.ACTION);
    expect(drawnCursor(game.scene.ui.getScreenText())).not.toBe(before);
    press(Button.CANCEL);
    expect(handler["filterBar"].openDropDown).toBe(false);

    // The biome filter has more options than it shows at once; Up from its top wraps to the last page
    press(Button.RIGHT);
    press(Button.RIGHT);
    press(Button.ACTION);
    const biome = openDropDown();
    expect(biome).toBe(handler["filterBar"].getFilter(DropDownColumn.BIOME));
    const total = biome?.options.length ?? 0;
    expect(game.scene.ui.getScreenText()?.groups?.[1]).toEqual({
      count: total,
      columns: 1,
      shownRows: { first: 0, count: 19 },
    });
    press(Button.UP);
    expect(game.scene.ui.getScreenText()?.groups?.[1].shownRows).toEqual({ first: total - 19, count: 19 });
    press(Button.DOWN);
    expect(game.scene.ui.getScreenText()?.groups?.[1].shownRows).toEqual({ first: 0, count: 19 });
    for (let i = 0; i < 20; i++) {
      press(Button.DOWN);
    }
    expect(game.scene.ui.getScreenText()?.groups?.[1].shownRows).toEqual({ first: 2, count: 19 });

    press(Button.CANCEL);
    press(Button.DOWN);
    expect(handler["filterMode"]).toBe(false);
  });

  it("describes the highlighted Pokémon as the panel beside the grid shows it: number, name and types", () => {
    expect(game.scene.ui.getScreenText()?.details).toEqual(["No. 0001 Bulbasaur", "Grass / Poison"]);

    game.scene.ui.processInput(Button.RIGHT);

    expect(game.scene.ui.getScreenText()?.details).toEqual(["No. 0002 Ivysaur", "Grass / Poison"]);
  });

  it("names a species never seen ??? in the grid, as the panel does when it is highlighted", () => {
    // Ivysaur never seen, though its starter is caught: the game greys its icon and the panel calls it ???
    const ivysaur = game.scene.gameData.dexData[SpeciesId.IVYSAUR];
    ivysaur.seenAttr = 0n;
    ivysaur.caughtAttr = 0n;
    game.scene.ui.processInput(Button.RIGHT);

    const screen = game.scene.ui.getScreenText();
    const grid = screen?.options?.slice(handler["filterBar"].numFilters) ?? [];
    expect(grid.slice(0, 3)).toEqual(["Bulbasaur", "???", "Venusaur"]);
    expect(screen?.details?.[0]).toBe("No. 0002 ???");
  });

  it("shows a species never seen with its types while its starter is caught, and with none once that is not", () => {
    // The game hides the type icons of a species never seen, then shows them again when its starter is caught (the
    // panel counts the form as seen), so the panel reads `???` over its types
    const ivysaur = game.scene.gameData.dexData[SpeciesId.IVYSAUR];
    ivysaur.seenAttr = 0n;
    ivysaur.caughtAttr = 0n;
    game.scene.ui.processInput(Button.RIGHT);
    expect(game.scene.ui.getScreenText()?.details).toEqual(["No. 0002 ???", "Grass / Poison"]);

    game.scene.gameData.dexData[SpeciesId.BULBASAUR].caughtAttr = 0n;
    game.scene.ui.processInput(Button.LEFT);
    game.scene.ui.processInput(Button.RIGHT);
    expect(game.scene.ui.getScreenText()?.details).toEqual(["No. 0002 ???"]);
  });

  it("names only the type icons shown, as a species never seen shows none", () => {
    const grass = game.scene.add.sprite(0, 0, "types").setFrame("grass");
    const poison = game.scene.add.sprite(0, 0, "types").setFrame("poison");
    expect(describeTypeIcons(grass, poison)).toBe("Grass / Poison");

    poison.setVisible(false);
    expect(describeTypeIcons(grass, poison)).toBe("Grass");
    grass.setVisible(false);
    expect(describeTypeIcons(grass, poison)).toBe("");
  });

  it("lists a species page's menu, and the ribbon tray as a grid beside it", async () => {
    settings.update("display", "showMissingRibbons", true);
    game.scene.ui.processInput(Button.ACTION);
    await expect.poll(() => game.scene.ui.getHandler()).toBeInstanceOf(PokedexPageUiHandler);
    const page = game.scene.ui.getHandler() as PokedexPageUiHandler;
    expect(page["species"].speciesId).toBe(SpeciesId.BULBASAUR);

    const menu = [
      "menuBaseStats",
      "menuAbilities",
      "menuLevelMoves",
      "menuEggMoves",
      "menuTmMoves",
      "menuBiomes",
      "menuNatures",
      "menuRibbons",
      "menuEvolutions",
    ].map(key => i18next.t(`pokedexUiHandler:${key}`));
    const ribbonName = (): string => {
      const tray = page["ribbonContainer"];
      return i18next.t(`ribbons:name.${getRibbonKey(tray["ribbons"][tray["trayCursor"]])}`);
    };
    const pressOnPage = (button: Button) => {
      game.scene.ui.processInput(button);
      const expected = page["isRibbonTrayOpen"] ? ribbonName() : menu[page.getCursor()];
      expect(drawnCursor(game.scene.ui.getScreenText())).toBe(expected);
    };

    const screen = game.scene.ui.getScreenText();
    expect(screen?.options).toEqual(menu);
    // The species panel: number, name and gender, category, types, growth rate and luck, counts and shiny variants
    // The number says what it is, as the list's does
    expect(screen?.details?.[0]).toMatch(/^No\. 0001 Bulbasaur [♂♀]$/);
    expect(screen?.details).toContain("Seed Pokémon");
    expect(screen?.details).toContain("Grass / Poison");
    expect(screen?.details).toContainEqual(expect.stringMatching(/^Growth Rate: Medium Slow · Luck: \d$/));
    expect(screen?.details).toContainEqual(
      expect.stringMatching(/^Candy Count ×\d+ · Pokémon Caught \d+ · Eggs Hatched \d+$/),
    );
    expect(screen?.details).toContainEqual(expect.stringMatching(/^Shiny (\[?★[123]\]? ?)+$/));

    // Up from the top wraps to the bottom
    pressOnPage(Button.UP);
    expect(page.getCursor()).toBe(menu.length - 1);
    pressOnPage(Button.DOWN);
    for (let i = 0; i < 7; i++) {
      pressOnPage(Button.DOWN);
    }
    expect(page.getCursor()).toBe(7);

    // The ribbon tray opens beside the menu, six to a row
    pressOnPage(Button.ACTION);
    expect(page["isRibbonTrayOpen"]).toBe(true);
    const ribbons = page["ribbonContainer"]["ribbons"].length;
    expect(game.scene.ui.getScreenText()?.groups).toEqual([
      { count: menu.length, columns: 1 },
      { count: ribbons, columns: Math.min(6, ribbons), beside: true },
    ]);
    pressOnPage(Button.RIGHT);
    pressOnPage(Button.DOWN);
    pressOnPage(Button.LEFT);
    pressOnPage(Button.LEFT);
    pressOnPage(Button.LEFT);
    pressOnPage(Button.UP);
    pressOnPage(Button.RIGHT);

    // Closing the tray leaves the cursor on Ribbons; closing the page goes back to the grid
    pressOnPage(Button.CANCEL);
    expect(page["isRibbonTrayOpen"]).toBe(false);
    expect(page.getCursor()).toBe(7);
    game.scene.ui.processInput(Button.CANCEL);
    await expect.poll(() => game.scene.ui.getHandler()).toBe(handler);
  });

  it("adds a species page's open info box: the base stats, then an ability's description under its list", async () => {
    game.scene.ui.processInput(Button.ACTION);
    await expect.poll(() => game.scene.ui.getHandler()).toBeInstanceOf(PokedexPageUiHandler);
    const details = () => game.scene.ui.getScreenText()?.details ?? [];

    game.scene.ui.processInput(Button.ACTION);
    await expect.poll(details).toContain("HP: 45 · Atk: 49 · Def: 49 · SpAtk: 65 · SpDef: 65 · Spd: 45 · Total: 318");

    game.scene.ui.processInput(Button.CANCEL);
    await expect.poll(details).not.toContainEqual(expect.stringMatching(/^HP: /));
    game.scene.ui.processInput(Button.DOWN);
    game.scene.ui.processInput(Button.ACTION);
    // The ability list opens over the page, which stays in view with the highlighted ability's description
    await expect.poll(() => game.scene.ui.mode).toBe(UiMode.OPTION_SELECT);
    expect(game.scene.ui.getScreenText()?.options?.[0]).toMatch(/Overgrow/);
    expect(details()).toContain("Grass / Poison");
    expect(details().at(-1)).toMatch(/Grass-type moves/);
  });
});
