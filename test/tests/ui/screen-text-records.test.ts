import { AbilityId } from "#enums/ability-id";
import { Button } from "#enums/buttons";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import type { ModifierOverride } from "#modifiers/modifier-type";
import { achvs } from "#system/achv";
import { GameManager } from "#test/framework/game-manager";
import type { AchvsUiHandler } from "#ui/achvs-ui-handler";
import type { GameStatsUiHandler } from "#ui/game-stats-ui-handler";
import type { RunHistoryUiHandler } from "#ui/run-history-ui-handler";
import { RunDisplayMode } from "#ui/run-info-ui-handler";
import type { ScreenText } from "#ui/ui-handler";
import { getBiomeName } from "#utils/common";
import i18next from "i18next";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { LOOKS, renderLook, stripAnsi } from "../../../scripts/terminal/looks";

const labels = { title: "", battle: "", log: "", message: "", actions: "", you: "", foe: "", next: "" };

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Draw the screen in every look, 80 columns wide, as plain text */
function drawn(screen: ScreenText | undefined): string[] {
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

/** The highlighted option's text in every look, cut to the look's width when it is a long list row */
const drawnMarks = (screen: ScreenText | undefined) =>
  drawn(screen).map(text =>
    text
      .match(/[▶❯›] ?\S+(?: \S+)*/g)
      ?.at(-1)
      ?.replace(/^[▶❯›] ?/, ""),
  );

/**
 * The highlighted grid cell's text in every look: the full text on its own line when the cell had to be cut,
 * otherwise the cell itself (icon grids have cells too narrow for a space)
 */
function drawnCell(screen: ScreenText | undefined): string | undefined {
  const cells = drawn(screen).map(text => text.match(/ › (.+?)\s*[│║]?\s*$/m)?.[1] ?? text.match(/[▶❯](\S+)/)?.[1]);
  expect(new Set(cells).size).toBe(1);
  return cells[0];
}

describe("UI - records screen text", () => {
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

  it("draws the achievement and voucher grids 18 icons a row, 4 rows shown, the cursor where the arrows move it", async () => {
    await game.importData("./test/utils/saves/everything.prsv");
    await game.runToTitle();
    // Every other achievement unlocked, so the grid shows names and `???` side by side
    game.scene.gameData.achvUnlocks = Object.fromEntries(
      Object.values(achvs)
        .filter((_, i) => i % 2 === 0)
        .map(achv => [achv.id, 1]),
    );
    const handler = game.scene.ui.handlers[UiMode.ACHIEVEMENTS] as AchvsUiHandler;
    // The header's key icon is a plain Phaser sprite, whose width a headless game cannot measure
    Object.defineProperty(handler["headerActionButton"], "displayWidth", { value: 16 });
    await game.scene.ui.setOverlayMode(UiMode.ACHIEVEMENTS);

    /** The highlighted item's place among all items, from the handler's cursor and scroll fields */
    const highlightedIndex = () => handler["scrollCursor"] * 18 + handler.getCursor();
    const check = () => {
      const screen = game.scene.ui.getScreenText();
      expect(screen?.groups).toEqual([
        { count: handler["currentTotal"], columns: 18, shownRows: { first: handler["scrollCursor"], count: 4 } },
      ]);
      expect(screen?.cursor).toBe(highlightedIndex());
      // The title under the grid names the highlighted item, as the game shows it
      expect(drawnCell(screen)).toBe(handler["titleText"].text);
    };

    check();
    // Along the first row and around its ends, down past the fourth row so the grid scrolls, back up past the
    // top so it wraps to the last rows, and down off the last row back to the top
    const presses = [
      Button.RIGHT,
      Button.RIGHT,
      Button.LEFT,
      Button.LEFT,
      Button.LEFT,
      Button.RIGHT,
      ...new Array(5).fill(Button.DOWN),
      ...new Array(6).fill(Button.UP),
      Button.DOWN,
    ];
    let scrolled = false;
    for (const button of presses) {
      game.scene.ui.processInput(button);
      check();
      scrolled ||= handler["scrollCursor"] > 0;
    }
    expect(scrolled).toBe(true);

    // The vouchers tab, the same grid
    game.scene.ui.processInput(Button.ACTION);
    check();
    for (const button of [Button.LEFT, Button.DOWN, Button.RIGHT, Button.UP, Button.UP]) {
      game.scene.ui.processInput(button);
      check();
    }

    game.scene.ui.processInput(Button.CANCEL);
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.TITLE));
  });

  it("draws the stats page's shown rows two to a row, scrolling with the arrows, with no cursor", async () => {
    await game.runToTitle();
    await game.scene.ui.setOverlayMode(UiMode.GAME_STATS);
    const handler = game.scene.ui.getHandler() as GameStatsUiHandler;

    const check = () => {
      const screen = game.scene.ui.getScreenText();
      expect(screen?.cursor).toBeUndefined();
      expect(screen?.groups).toEqual([
        { count: screen?.options?.length, columns: 2, shownRows: { first: handler.getCursor(), count: 9 } },
      ]);
      // Every stat the game shows is drawn, and the one just above them is not
      const shown = handler["statLabels"]
        .map((label, i) => [label.text, handler["statValues"][i].text])
        .filter(([label]) => label);
      expect(shown.length).toBeGreaterThan(0);
      for (const text of drawn(screen)) {
        for (const [label, value] of shown) {
          expect(text).toMatch(new RegExp(`${escapeRegExp(label)} +${escapeRegExp(value)}`));
        }
        const above = screen?.options?.[(handler.getCursor() - 1) * 2];
        // A stat may read the same as one shown (`??? 0`); only a different one tells the rows apart
        if (above && !shown.some(cell => cell.join(" ") === above)) {
          expect(text).not.toContain(above);
        }
      }
    };

    check();
    // Down to the last page, once past it (which does nothing), and back up to the top
    const downs = handler["maxCursorPos"] + 1;
    for (const button of [...new Array(downs).fill(Button.DOWN), ...new Array(downs).fill(Button.UP)]) {
      game.scene.ui.processInput(button);
      check();
    }
    expect(handler.getCursor()).toBe(0);

    game.scene.ui.processInput(Button.CANCEL);
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.TITLE));
  });

  it("draws the run history as one row per run, 3 shown, and a run's details with no cursor", async () => {
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    const session = game.scene.gameData.getSessionSaveData();
    for (let wave = 1; wave <= 4; wave++) {
      await game.scene.gameData.saveRunHistory({ ...session, waveIndex: wave, timestamp: 1_000_000 * wave }, false);
    }
    await game.scene.ui.setOverlayMode(UiMode.RUN_HISTORY);
    const handler = game.scene.ui.getHandler() as RunHistoryUiHandler;
    await vi.waitFor(() => expect(handler["runs"]).toHaveLength(4));

    /** The highlighted run, from where the game puts its cursor frame, 56 pixels a run */
    const highlightedRun = () => handler["runs"][((handler["cursorObj"]?.["y"] ?? Number.NaN) - 4) / 56];
    const check = () => {
      const screen = game.scene.ui.getScreenText();
      expect(screen?.groups).toEqual([
        { count: 4, columns: 1, shownRows: { first: handler["scrollCursor"], count: 3 } },
      ]);
      // The run's mode and wave line, as drawn in its own window
      const modeLine = highlightedRun().list.find(obj => /Wave \d/.test((obj as Phaser.GameObjects.Text).text));
      for (const mark of drawnMarks(screen)) {
        expect(mark).toContain((modeLine as Phaser.GameObjects.Text).text);
      }
    };

    check();
    // Down to the last run so the list scrolls, off its end back to the top, and up past the top to the bottom
    let scrolled = false;
    for (const button of [Button.DOWN, Button.DOWN, Button.DOWN, Button.DOWN, Button.UP, Button.UP, Button.UP]) {
      game.scene.ui.processInput(button);
      check();
      scrolled ||= handler["scrollCursor"] > 0;
    }
    expect(scrolled).toBe(true);

    // A run's details: no cursor, the run's result and its party, which the arrows do not move through
    game.scene.ui.processInput(Button.ACTION);
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.RUN_INFO));
    const info = game.scene.ui.getScreenText();
    expect(info?.cursor).toBeUndefined();
    expect(info?.message).toBe("Run Info");
    expect(info?.options?.[0]).toMatch(/Wave 3/);
    expect(info?.options?.some(option => option.startsWith("Pikachu"))).toBe(true);
    // The left column, then the party beside it, as the game draws them
    expect(info?.groups).toEqual([
      { count: info?.groups?.[0].count, columns: 1 },
      { count: info?.groups?.[1].count, columns: 1, beside: true },
    ]);
    expect(info?.options?.[info.groups?.[0].count ?? -1]).toMatch(/^Pikachu/);
    for (const text of drawn(info)) {
      expect(text).toContain("Pikachu");
      expect(text).not.toMatch(/[▶❯]/);
    }

    game.scene.ui.processInput(Button.LEFT);
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.RUN_HISTORY));
    game.scene.ui.processInput(Button.CANCEL);
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.COMMAND));
  });

  it("sets each line of a member's box apart alike, with one colon after a label the language keeps whole", async () => {
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    const timestamp = Date.UTC(2026, 11, 5, 4, 14, 48);
    await game.scene.gameData.saveRunHistory({ ...game.scene.gameData.getSessionSaveData(), timestamp }, false);
    const language = i18next.resolvedLanguage;
    // Korean keeps the ability label whole ("특성:"), where English cuts it to its first letter
    i18next.resolvedLanguage = "ko";
    try {
      await game.scene.ui.setOverlayMode(UiMode.RUN_HISTORY);
      const history = game.scene.ui.getHandler() as RunHistoryUiHandler;
      await vi.waitFor(() => expect(history["runs"]).toHaveLength(1));
      // The run's date as the game's language writes dates
      expect(game.scene.ui.getScreenText()?.options?.[0]).toContain(new Date(timestamp).toLocaleString("ko"));

      game.scene.ui.processInput(Button.ACTION);
      await vi.waitFor(() => expect(game.scene.ui.getScreenText()?.groups).toBeDefined());
      const info = game.scene.ui.getScreenText();
      const [name, stats] = info?.options?.slice(info.groups?.[0].count) ?? [];
      expect(name).toMatch(/^Pikachu · Lv\.? ?5 - \S+ · Ability: Ball Fetch$/);
      // All six stats, the two columns the game draws them in one after the other
      expect(stats?.split(" · ")).toEqual([
        expect.stringMatching(/^HP: \d+$/),
        ...["Atk", "Def", "SpAtk", "SpDef", "Spd"].map(stat =>
          expect.stringMatching(new RegExp(`^${stat}: \\d+[↑↓]?$`)),
        ),
      ]);
    } finally {
      i18next.resolvedLanguage = language ?? "en";
    }

    game.scene.ui.processInput(Button.LEFT);
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.RUN_HISTORY));
    game.scene.ui.processInput(Button.CANCEL);
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.COMMAND));
  });

  it("says the run history is empty only once it has found no runs, not while it loads them", async () => {
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    await game.scene.ui.setOverlayMode(UiMode.RUN_HISTORY);
    const handler = game.scene.ui.getHandler() as RunHistoryUiHandler;
    if (!handler["shownEmpty"]) {
      expect(game.scene.ui.getScreenText()?.message).not.toBe("Empty");
    }
    await vi.waitFor(() => expect(handler["shownEmpty"]).toBe(true));
    expect(game.scene.ui.getScreenText()).toMatchObject({ message: "Empty", options: [] });

    game.scene.ui.processInput(Button.CANCEL);
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.COMMAND));
  });

  it("keeps a run's items in its left column above its length, and names whose held items each box lists", async () => {
    game.override
      // Enough items for more than one row of icons
      .startingModifier(
        [
          "EXP_SHARE",
          "LURE",
          "SUPER_LURE",
          "MAX_LURE",
          "AMULET_COIN",
          "EXP_CHARM",
          "MAP",
          "SUPER_EXP_CHARM",
          "SHINY_CHARM",
        ].map(name => ({ name, ...(name === "EXP_SHARE" ? { count: 2 } : {}) }) as ModifierOverride),
      )
      .startingHeldItems([{ name: "LEFTOVERS" }]);
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    await game.scene.gameData.saveRunHistory(game.scene.gameData.getSessionSaveData(), false);
    await game.scene.ui.setOverlayMode(UiMode.RUN_HISTORY);
    const history = game.scene.ui.getHandler() as RunHistoryUiHandler;
    await vi.waitFor(() => expect(history["runs"]).toHaveLength(1));
    game.scene.ui.processInput(Button.ACTION);
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.RUN_INFO));

    // The item icons sit in scaled containers; read at their real places they come before the run's length
    await vi.waitFor(() => expect(game.scene.ui.getScreenText()?.groups).toBeDefined());
    const info = game.scene.ui.getScreenText();
    const left = info?.options?.slice(0, info.groups?.[0].count) ?? [];
    const length = left.findIndex(row => row.startsWith("Run Length"));
    const lastItem = left.findLastIndex(row => /EXP\. Share|Lure|Amulet Coin|Charm|Map/.test(row));
    expect(lastItem).toBeGreaterThan(-1);
    expect(lastItem).toBeLessThan(length);
    // Each icon's stack count reads as the number the game draws on it
    expect(left).toContainEqual(expect.stringMatching(/^Exp\. All 2$/));
    expect(left.join(" ")).not.toContain("item-count");
    expect(info?.details).toEqual(["E Held Items"]);

    // E swaps each box's details for its held items; the box still says whose they are
    game.scene.ui.processInput(Button.CYCLE_ABILITY);
    const held = game.scene.ui.getScreenText();
    const box = held?.options?.slice(held.groups?.[0].count) ?? [];
    expect(box[0]).toBe("Pikachu");
    expect(box.join(" ")).toMatch(/Leftovers 1/);

    game.scene.ui.processInput(Button.LEFT);
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.RUN_HISTORY));
    game.scene.ui.processInput(Button.CANCEL);
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.COMMAND));
  });

  it("describes a won run's hall of fame and ending pages in place of its details while they are shown", async () => {
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    await game.scene.gameData.saveRunHistory(game.scene.gameData.getSessionSaveData(), true);
    await game.scene.ui.setOverlayMode(UiMode.RUN_HISTORY);
    const history = game.scene.ui.getHandler() as RunHistoryUiHandler;
    await vi.waitFor(() => expect(history["runs"]).toHaveLength(1));
    game.scene.ui.processInput(Button.ACTION);
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.RUN_INFO));

    expect(game.scene.ui.getScreenText()?.options?.[0]).toMatch(/^Victory/);
    // The keys that open the two pages, named as the game's key icons beside them show them
    expect(game.scene.ui.getScreenText()?.options).toEqual(
      expect.arrayContaining(["R View Hall of Fame!", "F View ending art!"]),
    );
    // R shows the hall of fame over the details, with the party named; R again hides it
    game.scene.ui.processInput(Button.CYCLE_SHINY);
    expect(game.scene.ui.getScreenText()?.options).toContain("Pikachu");
    expect(game.scene.ui.getScreenText()?.options?.[0]).not.toMatch(/^Victory/);
    game.scene.ui.processInput(Button.CYCLE_SHINY);
    expect(game.scene.ui.getScreenText()?.options?.[0]).toMatch(/^Victory/);
    // F shows the ending art; Left goes back to the details, then to the list
    game.scene.ui.processInput(Button.CYCLE_FORM);
    expect(game.scene.ui.getScreenText()?.options).toEqual(["Congratulations!"]);
    game.scene.ui.processInput(Button.LEFT);
    expect(game.scene.ui.getScreenText()?.options?.[0]).toMatch(/^Victory/);

    game.scene.ui.processInput(Button.LEFT);
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.RUN_HISTORY));
    game.scene.ui.processInput(Button.CANCEL);
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.COMMAND));
  });

  it("opens a saved run's preview (Right on a save slot) with its wave and biome, and Left leaves it", async () => {
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    const session = game.scene.gameData.parseSessionData(JSON.stringify(game.scene.gameData.getSessionSaveData()));
    await game.scene.ui.setOverlayMode(UiMode.RUN_INFO, session, RunDisplayMode.SESSION_PREVIEW);
    await vi.waitFor(() => expect(game.scene.ui.getScreenText()?.groups).toBeDefined());

    const options = game.scene.ui.getScreenText()?.options ?? [];
    expect(options).toContain("Wave 1");
    expect(options).toContain(getBiomeName(session.arena.biome));
    expect(options.some(option => option.startsWith("Pikachu"))).toBe(true);

    game.scene.ui.processInput(Button.LEFT);
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.COMMAND));
  });
});
