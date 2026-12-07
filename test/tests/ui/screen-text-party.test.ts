import { allMoves } from "#data/data-lists";
import { Status } from "#data/status-effect";
import { AbilityId } from "#enums/ability-id";
import { BerryType } from "#enums/berry-type";
import { Button } from "#enums/buttons";
import { MoveId } from "#enums/move-id";
import { PartyUiMode } from "#enums/party-ui-mode";
import { SpeciesId } from "#enums/species-id";
import { StatusEffect } from "#enums/status-effect";
import { UiMode } from "#enums/ui-mode";
import { GameManager } from "#test/framework/game-manager";
import type { PartyUiHandler } from "#ui/party-ui-handler";
import { type SummaryUiHandler, SummaryUiMode } from "#ui/summary-ui-handler";
import type { ScreenText } from "#ui/ui-handler";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { LOOKS, renderLook, stripAnsi } from "../../../scripts/terminal/looks";

const labels = { title: "", battle: "", log: "", message: "", actions: "", you: "", foe: "", next: "" };

/** Draw the screen in every look, 80 columns wide, as plain lines */
function drawnLooks(screen: ScreenText | undefined): string[] {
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

/**
 * Draw the screen in every look, 80 columns wide, and read back the highlighted option's text: the last
 * one marked ▶ (or ›, the full text a cut grid cell is followed by).
 */
function drawnCursor(screen: ScreenText | undefined): string | undefined {
  const drawn = drawnLooks(screen).map(text => {
    const marked = text.match(/[▶❯›] ?\S+(?: \S+)*/g);
    return marked?.at(-1)?.replace(/^[▶❯›] ?/, "");
  });
  expect(new Set(drawn).size).toBe(1);
  return drawn[0];
}

/** Whether every look draws the two texts on one line, so they sit level with each other */
function drawnLevel(screen: ScreenText | undefined, left: string, right: string): boolean {
  return drawnLooks(screen).every(text => text.split("\n").some(line => line.includes(left) && line.includes(right)));
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const SPECIES = [SpeciesId.PIKACHU, SpeciesId.BULBASAUR, SpeciesId.CHARMANDER, SpeciesId.SQUIRTLE] as const;

describe("UI - party screen text", () => {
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
      .ability(AbilityId.BALL_FETCH)
      .moveset([MoveId.TACKLE, MoveId.GROWL])
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH);
  });

  /** What the game highlights, read from the selected look of its own slots and buttons, as a pattern */
  const highlighted = (handler: PartyUiHandler): RegExp => {
    const lit = [
      // A member an item is moved from is marked ✓
      ...handler["partySlots"].map((slot, i) => [slot["selected"], `(✓ )?${game.scene.getPlayerParty()[i].name} `]),
      [handler["partyCancelButton"]["selected"], "Cancel$"],
      [handler["partyDiscardModeButton"]["selected"], `${handler["partyDiscardModeButton"]["textBox"].text}$`],
    ].filter(([selected]) => selected);
    expect(lit).toHaveLength(1);
    return new RegExp(`^${lit[0][1]}`);
  };

  /** @returns Every option the cursor was drawn on, so a test can check the presses reached each side */
  const pressAndCheck = (handler: PartyUiHandler, presses: Button[]): string[] =>
    presses.map(button => {
      game.scene.ui.processInput(button);
      const drawn = drawnCursor(game.scene.ui.getScreenText());
      expect(drawn).toMatch(highlighted(handler));
      return drawn ?? "";
    });

  /** Open the party from the command menu's Pokémon option */
  const openParty = async (): Promise<PartyUiHandler> => {
    game.scene.ui.processInput(Button.DOWN);
    game.scene.ui.processInput(Button.ACTION);
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.PARTY));
    return game.scene.ui.getHandler() as PartyUiHandler;
  };

  /** Open the party in the item-transfer mode, whose Cancel goes back to the command menu */
  const openItemManage = async (): Promise<PartyUiHandler> => {
    await game.scene.ui.setMode(UiMode.PARTY, PartyUiMode.MODIFIER_TRANSFER, -1, () =>
      game.scene.ui.setMode(UiMode.COMMAND, 0),
    );
    return game.scene.ui.getHandler() as PartyUiHandler;
  };

  /** Going back is asynchronous; finishing it inside the next test's scene reset crashes the command menu */
  const backToCommand = async () => {
    game.scene.ui.processInput(Button.CANCEL);
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.COMMAND));
  };

  const names = () => game.scene.getPlayerParty().map(pokemon => pokemon.name);

  // Every arrow from every side: the left slot, the right column, Cancel, and moves that go nowhere
  const presses = [
    Button.LEFT,
    Button.RIGHT,
    Button.DOWN,
    Button.RIGHT,
    Button.LEFT,
    Button.RIGHT,
    Button.DOWN,
    Button.DOWN,
    Button.DOWN,
    Button.RIGHT,
    Button.LEFT,
    Button.DOWN,
    Button.UP,
    Button.UP,
    Button.LEFT,
    Button.UP,
    Button.UP,
    Button.UP,
    Button.LEFT,
    Button.UP,
    Button.RIGHT,
  ];
  // Then across the toggle: down onto it and off it, Left from Cancel onto it and Right back
  const togglePresses = [
    ...presses,
    Button.DOWN,
    Button.DOWN,
    Button.UP,
    Button.LEFT,
    Button.RIGHT,
    Button.UP,
    Button.UP,
    Button.DOWN,
    Button.DOWN,
    Button.RIGHT,
    Button.LEFT,
    Button.DOWN,
  ];

  it("shows a member's level and status, which the game draws by icons (Lv., the status)", async () => {
    game.override.battleStyle("single").statusEffect(StatusEffect.POISON);
    await game.classicMode.startBattle(...SPECIES);
    await openParty();

    const options = game.scene.ui.getScreenText()?.options ?? [];
    expect(options[0]).toMatch(/ poisoning$/);
    const [lead] = game.scene.getPlayerParty();
    expect(options[0]).toMatch(new RegExp(`^${lead.name} Lv\\.${lead.level}\\b`));

    await backToCommand();
  });

  it("shows a fainted member by its empty HP, with no status text the game has no words for", async () => {
    game.override.battleStyle("single");
    await game.classicMode.startBattle(...SPECIES);
    const fainted = game.scene.getPlayerParty()[1];
    fainted.hp = 0;
    fainted.status = new Status(StatusEffect.FAINT);
    await openParty();

    const row = (game.scene.ui.getScreenText()?.options ?? []).find(option => option.startsWith(`${fainted.name} `));
    expect(row).toMatch(new RegExp(` 0/${fainted.getMaxHp()}$`));

    await game.scene.ui.setOverlayMode(UiMode.SUMMARY, fainted);
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.SUMMARY));
    const summary = game.scene.ui.getScreenText();
    expect([...(summary?.options ?? []), ...(summary?.details ?? [])].join("\n")).not.toMatch(/description/);
    // Nor a status label left with nothing after it
    const statusLabel = game.scene.ui.getHandler()["statusLabel"].text;
    expect([...(summary?.options ?? []), ...(summary?.details ?? [])].join("\n")).not.toContain(statusLabel);

    game.scene.ui.processInput(Button.CANCEL);
    await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.PARTY));
    await backToCommand();
  });

  it("lays out a singles party as the lead on the left and the bench beside it, Cancel at its bottom", async () => {
    game.override.battleStyle("single");
    await game.classicMode.startBattle(...SPECIES);
    const handler = await openParty();

    const screen = game.scene.ui.getScreenText();
    expect(screen?.groups).toEqual([
      { count: 1, columns: 1 },
      { count: 4, columns: 1, beside: true },
    ]);
    expect(screen?.options?.at(-1)).toBe("Cancel");
    expect(drawnLevel(screen, names()[0], names()[1])).toBe(true);
    expect(new Set(pressAndCheck(handler, presses)).size).toBe(5);

    await backToCommand();
  });

  it("lays out a doubles party as both leads on the left and the bench beside them, Cancel at its bottom", async () => {
    game.override.battleStyle("double");
    await game.classicMode.startBattle(...SPECIES);
    const handler = await openParty();

    const screen = game.scene.ui.getScreenText();
    expect(screen?.groups).toEqual([
      { count: 2, columns: 1 },
      { count: 3, columns: 1, beside: true },
    ]);
    expect(drawnLevel(screen, names()[0], names()[2])).toBe(true);
    expect(drawnLevel(screen, names()[1], names()[3])).toBe(true);
    expect(new Set(pressAndCheck(handler, presses)).size).toBe(5);

    await backToCommand();
  });

  it("puts the item-transfer toggle at the bottom of the left side in singles, level with Cancel", async () => {
    game.override.battleStyle("single");
    await game.classicMode.startBattle(...SPECIES);
    const handler = await openItemManage();

    const screen = game.scene.ui.getScreenText();
    expect(screen?.groups).toEqual([
      { count: 4, columns: 1 },
      { count: 4, columns: 1, beside: true },
    ]);
    const toggle = handler["partyDiscardModeButton"]["textBox"].text;
    expect(screen?.options?.slice(1, 4)).toEqual(["", "", toggle]);
    expect(drawnLevel(screen, toggle, "Cancel")).toBe(true);
    const drawn = pressAndCheck(handler, togglePresses);
    expect(new Set(drawn).size).toBe(6);

    await backToCommand();
  });

  it("puts the item-transfer toggle at the bottom of the left side in doubles, level with Cancel", async () => {
    game.override.battleStyle("double");
    await game.classicMode.startBattle(...SPECIES);
    const handler = await openItemManage();

    const screen = game.scene.ui.getScreenText();
    expect(screen?.groups).toEqual([
      { count: 3, columns: 1 },
      { count: 3, columns: 1, beside: true },
    ]);
    const toggle = handler["partyDiscardModeButton"]["textBox"].text;
    expect(drawnLevel(screen, toggle, "Cancel")).toBe(true);
    const drawn = pressAndCheck(handler, togglePresses);
    expect(new Set(drawn).size).toBe(6);

    await backToCommand();
  });

  it("keeps Cancel level with the toggle when there is no bench to fill the right side", async () => {
    game.override.battleStyle("single");
    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    const handler = await openItemManage();

    const screen = game.scene.ui.getScreenText();
    const toggle = handler["partyDiscardModeButton"]["textBox"].text;
    expect(screen?.groups).toEqual([
      { count: 2, columns: 1 },
      { count: 2, columns: 1, beside: true },
    ]);
    expect(screen?.options?.slice(1)).toEqual([toggle, "", "Cancel"]);
    const drawn = pressAndCheck(handler, [
      Button.DOWN,
      Button.DOWN,
      Button.DOWN,
      Button.RIGHT,
      Button.LEFT,
      Button.RIGHT,
      Button.UP,
      Button.UP,
      Button.UP,
      Button.LEFT,
      Button.LEFT,
      Button.DOWN,
    ]);
    expect(new Set(drawn).size).toBe(3);

    await backToCommand();
  });

  it("keeps the party rows in sight while a member's menu is open, the picked member marked", async () => {
    game.override.battleStyle("single");
    await game.classicMode.startBattle(...SPECIES);
    const handler = await openParty();

    game.scene.ui.processInput(Button.DOWN); // the first bench member
    game.scene.ui.processInput(Button.ACTION);
    expect(handler["optionsMode"]).toBe(true);

    const details = game.scene.ui.getScreenText()?.details ?? [];
    for (const name of names()) {
      expect(details.some(line => line.includes(name))).toBe(true);
    }
    expect(details.filter(line => line.startsWith("✓ "))).toEqual([
      expect.stringMatching(new RegExp(`^✓ ${escaped(names()[1])} `)),
    ]);

    game.scene.ui.processInput(Button.CANCEL);
    await backToCommand();
  });

  it("keeps the layout while choosing where to transfer an item", async () => {
    game.override.battleStyle("single").startingHeldItems([{ name: "BERRY", count: 1, type: BerryType.SITRUS }]);
    await game.classicMode.startBattle(...SPECIES);
    const handler = await openItemManage();

    game.scene.ui.processInput(Button.ACTION); // the lead's held items
    game.scene.ui.processInput(Button.ACTION); // its berry
    expect(handler["transferMode"]).toBe(true);
    expect(handler["optionsMode"]).toBe(false);

    expect(game.scene.ui.getScreenText()?.groups).toEqual([
      { count: 4, columns: 1 },
      { count: 4, columns: 1, beside: true },
    ]);
    // The lead the berry is moved from is marked, and only it
    const marked = game.scene.ui.getScreenText()?.options?.filter(option => option.startsWith("✓ "));
    expect(marked).toEqual([expect.stringMatching(new RegExp(`^✓ ${game.scene.getPlayerParty()[0].name} `))]);
    expect(new Set(pressAndCheck(handler, togglePresses)).size).toBe(6);

    game.scene.ui.processInput(Button.CANCEL); // stop transferring
    expect(handler["transferMode"]).toBe(false);
    await backToCommand();
  });

  describe("summary", () => {
    // The tab images' pixel text, named in the game's language
    const TABS = ["Pokémon Info", "Stats", "Moveset"];

    /** What the game highlights, read from its own page and move cursors, as a pattern */
    const summaryHighlighted = (handler: SummaryUiHandler): RegExp => {
      if (!handler["moveSelect"]) {
        return new RegExp(`^${TABS[handler["cursor"]]}$`);
      }
      const row = handler["moveCursor"];
      const name =
        row < 4 ? (handler["pokemon"]?.moveset[row]?.getName() ?? "-") : (handler["newMove"]?.name ?? "Cancel");
      const mark = row === handler["selectedMoveIndex"] ? "✓ " : "";
      return new RegExp(`^${escaped(mark + name)}( |$)`);
    };

    const settle = async (handler: SummaryUiHandler) => {
      await vi.waitFor(() => expect(handler["transitioning"]).toBeFalsy());
      await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.SUMMARY));
    };

    const pressSummary = async (handler: SummaryUiHandler, presses: Button[]): Promise<string[]> => {
      const drawn: string[] = [];
      for (const button of presses) {
        game.scene.ui.processInput(button);
        await settle(handler);
        const cursor = drawnCursor(game.scene.ui.getScreenText());
        expect(cursor).toMatch(summaryHighlighted(handler));
        drawn.push(cursor ?? "");
      }
      return drawn;
    };

    /** Open the lead's summary from the party screen's member menu */
    const openSummary = async (): Promise<SummaryUiHandler> => {
      await openParty();
      game.scene.ui.processInput(Button.ACTION);
      const index = game.scene.ui.getScreenText()?.options?.indexOf("Summary") ?? -1;
      expect(index).toBeGreaterThanOrEqual(0);
      for (let i = 0; i < index; i++) {
        game.scene.ui.processInput(Button.DOWN);
      }
      game.scene.ui.processInput(Button.ACTION);
      await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.SUMMARY));
      return game.scene.ui.getHandler() as SummaryUiHandler;
    };

    it("draws the page tabs as one row, with the move list under them on the moves page", async () => {
      game.override.battleStyle("single");
      await game.classicMode.startBattle(...SPECIES);
      const handler = await openSummary();

      const pages = game.scene.ui.getScreenText();
      expect(pages?.options).toEqual(TABS);
      expect(pages?.groups).toEqual([{ count: 3, columns: 3 }]);
      expect(pages?.details?.join(" ")).toContain(game.scene.getPlayerParty()[0].name);

      // Across the tabs and into the move list, round it both ways, then Left back out to the tabs
      const drawn = await pressSummary(handler, [
        Button.LEFT,
        Button.RIGHT,
        Button.DOWN,
        Button.UP,
        Button.RIGHT,
        Button.DOWN,
        Button.DOWN,
        Button.DOWN,
        Button.DOWN,
        Button.DOWN,
        Button.UP,
        Button.UP,
        Button.RIGHT,
        Button.LEFT,
        Button.LEFT,
        Button.LEFT,
      ]);
      // Reaching the Moves tab puts the cursor straight into the move list, so the tab itself is never lit
      expect(new Set(drawn)).toEqual(
        new Set(["Pokémon Info", "Stats", "Tackle 35/35", "Growl 40/40", "- --/--", "Cancel"]),
      );

      const moves = await pressSummary(handler, [Button.RIGHT, Button.RIGHT]);
      expect(moves.at(-1)).toMatch(/^Tackle /);
      const screen = game.scene.ui.getScreenText();
      expect(screen?.groups).toEqual([
        { count: 3, columns: 3 },
        { count: 5, columns: 1 },
      ]);
      expect(screen?.options?.slice(3)).toEqual(["Tackle 35/35", "Growl 40/40", "- --/--", "- --/--", "Cancel"]);

      game.scene.ui.processInput(Button.CANCEL); // leave the move list
      game.scene.ui.processInput(Button.CANCEL); // leave the summary
      await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.PARTY));
      await backToCommand();
    });

    it("describes what each page's icons show and keeps its lines apart, the highlighted move's info included", async () => {
      game.override
        .battleStyle("single")
        .statusEffect(StatusEffect.POISON)
        .startingHeldItems([{ name: "BERRY", type: BerryType.SITRUS }]);
      await game.classicMode.startBattle(SpeciesId.BULBASAUR);
      const handler = await openSummary();

      const profile = game.scene.ui.getScreenText()?.details ?? [];
      // The game's "label/" pairs read as label and value, and the trainer's ID stays apart from the name
      expect(profile).toContain("Type: Grass Poison");
      expect(profile.find(line => line.startsWith("OT:"))).toMatch(/^OT: \S+ · ID No\.\d+$/);
      // The screen's header repeats the first tab's name; the tabs name the pages
      expect(profile).not.toContain("Pokémon Info");
      // The dex number says what it is, as the Pokédex does
      expect(profile).toContain("No. 0001");
      // Numbers the game marks with an icon or a pixel-text label say what they are
      const { level, friendship } = game.field.getPlayerPokemon();
      expect(profile.some(line => /^Candy Count ×\d+$/.test(line))).toBe(true);
      expect(profile).toContain(`Friendship ${friendship}/255`);
      expect(profile.some(line => line.includes(`Lv.${level}`))).toBe(true);
      expect(profile).toContain("Ability: Ball Fetch");
      expect(profile.some(line => /^Status poisoning\b/.test(line))).toBe(true);
      // The trainer, the ability and the memo are rows of their own
      expect(profile.find(line => line.startsWith("OT:"))).not.toMatch(/Ball Fetch|nature/);
      // The move info box belongs to the moves page
      expect(profile.join(" ")).not.toContain("Power");

      await pressSummary(handler, [Button.RIGHT]);
      const stats = game.scene.ui.getScreenText()?.details ?? [];
      expect(stats.join(" ")).toContain("Sitrus Berry");
      // The page's two columns of stats stay apart: each line holds one stat of each column
      expect(stats.find(line => line.includes(" HP "))).toMatch(/^\D+ \d+\/\d+ · \D+ \d+\b/);

      // Reaching the Moves tab puts the cursor on the first move
      await pressSummary(handler, [Button.RIGHT]);
      const moves = game.scene.ui.getScreenText()?.details ?? [];
      expect(moves).toContain("Tackle · Normal · Physical · Power 40 · Accuracy 100");
      expect(moves.join(" ")).toContain(allMoves[MoveId.TACKLE].effect);

      game.scene.ui.processInput(Button.CANCEL); // leave the move list
      game.scene.ui.processInput(Button.CANCEL); // leave the summary
      await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.PARTY));
      await backToCommand();
    });

    it("takes no title from the battle message box the page covers, nor does a menu opened over it", async () => {
      game.override.battleStyle("single");
      await game.classicMode.startBattle(...SPECIES);
      expect(game.scene.ui.fullScreen).toBe(false);
      const handler = await openSummary();
      // The page covers the whole screen, the field under it out of view
      expect(game.scene.ui.fullScreen).toBe(true);
      // The battle message box under the page was left asking a question
      game.scene.ui.getMessageHandler().showText("Will you switch Pokémon?", { delay: 0 });
      expect(game.scene.ui.getMessageHandler().getScreenText()?.message).toBe("Will you switch Pokémon?");

      expect(game.scene.ui.getScreenText()?.message).toBeUndefined();
      await pressSummary(handler, [Button.RIGHT, Button.RIGHT]);
      game.scene.ui.processInput(Button.ACTION); // the move's menu
      await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.OPTION_SELECT));
      expect(game.scene.ui.getScreenText()?.message).toBeUndefined();
      expect(game.scene.ui.fullScreen).toBe(true);

      game.scene.ui.processInput(Button.CANCEL);
      await settle(handler);
      game.scene.ui.processInput(Button.CANCEL);
      game.scene.ui.processInput(Button.CANCEL);
      await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.PARTY));
      await backToCommand();
    });

    it("marks the move picked to swap while the cursor looks for where it goes", async () => {
      game.override.battleStyle("single");
      await game.classicMode.startBattle(...SPECIES);
      const handler = await openSummary();
      await pressSummary(handler, [Button.RIGHT, Button.RIGHT]);

      game.scene.ui.processInput(Button.ACTION); // the move's menu
      await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.OPTION_SELECT));
      // The menu opens over the summary, which stays in view under it, naming the move the menu is for
      expect(game.scene.ui.getScreenText()?.details).toContain("Tackle · Normal · Physical · Power 40 · Accuracy 100");
      game.scene.ui.processInput(Button.ACTION); // Swap Move
      await settle(handler);
      expect(handler["selectedMoveIndex"]).toBe(0);

      const drawn = await pressSummary(handler, [Button.UP, Button.DOWN, Button.DOWN]);
      expect(drawn).toEqual(["Cancel", "✓ Tackle 35/35", "Growl 40/40"]);

      game.scene.ui.processInput(Button.ACTION); // swap them
      expect(handler["selectedMoveIndex"]).toBe(-1);
      expect(game.scene.ui.getScreenText()?.options?.slice(3, 5)).toEqual(["Growl 40/40", "Tackle 35/35"]);
      await pressSummary(handler, [Button.UP, Button.DOWN]);

      game.scene.ui.processInput(Button.CANCEL);
      game.scene.ui.processInput(Button.CANCEL);
      await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.PARTY));
      await backToCommand();
    });

    it("puts the move being learned in the list's last row", async () => {
      game.override.battleStyle("single");
      await game.classicMode.startBattle(...SPECIES);
      const newMove = allMoves[MoveId.THUNDERBOLT];
      await game.scene.ui.setMode(
        UiMode.SUMMARY,
        game.scene.getPlayerPokemon(),
        SummaryUiMode.LEARN_MOVE,
        newMove,
        () => game.scene.ui.setMode(UiMode.COMMAND, 0),
      );
      const handler = game.scene.ui.getHandler() as SummaryUiHandler;
      await settle(handler);

      expect(drawnCursor(game.scene.ui.getScreenText())).toMatch(summaryHighlighted(handler));
      expect(game.scene.ui.getScreenText()?.options?.at(-1)).toMatch(/^Thunderbolt /);
      const drawn = await pressSummary(handler, [
        Button.DOWN,
        Button.UP,
        Button.LEFT,
        Button.LEFT,
        Button.RIGHT,
        Button.RIGHT,
        Button.UP,
      ]);
      expect(drawn).toEqual(expect.arrayContaining(["Stats", "Pokémon Info", "Tackle 35/35"]));

      game.scene.ui.processInput(Button.CANCEL); // give up learning it
      await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.COMMAND));
    });
  });
});
