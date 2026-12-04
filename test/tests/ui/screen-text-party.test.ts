import { AbilityId } from "#enums/ability-id";
import { Button } from "#enums/buttons";
import { MoveId } from "#enums/move-id";
import { PartyUiMode } from "#enums/party-ui-mode";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { GameManager } from "#test/framework/game-manager";
import type { PartyUiHandler } from "#ui/party-ui-handler";
import type { ScreenText } from "#ui/ui-handler";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { LOOKS, renderLook, stripAnsi } from "../../../scripts/terminal/looks";

const labels = { title: "", battle: "", log: "", message: "", actions: "", you: "", foe: "", next: "" };

/**
 * Draw the screen in every look, 80 columns wide, and read back the highlighted option's text: the last
 * one marked ▶, since a cut grid cell is followed by its full text.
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
    const marked = stripAnsi(renderLook(look, frame, labels, 80)).match(/[▶❯] ?\S+(?: \S+)*/g);
    return marked?.at(-1)?.replace(/^[▶❯] ?/, "");
  });
  expect(new Set(drawn).size).toBe(1);
  return drawn[0];
}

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
      ...handler["partySlots"].map((slot, i) => [slot["selected"], `${game.scene.getPlayerParty()[i].name} `]),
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

  it("lays out a singles party as the lead on the left, the bench on the right, then Cancel", async () => {
    game.override.battleStyle("single");
    await game.classicMode.startBattle(...SPECIES);
    const handler = await openParty();

    const screen = game.scene.ui.getScreenText();
    expect(screen?.groups).toEqual([
      { count: 1, columns: 1 },
      { count: 3, columns: 1 },
      { count: 1, columns: 1 },
    ]);
    expect(screen?.options?.at(-1)).toBe("Cancel");
    expect(new Set(pressAndCheck(handler, presses)).size).toBe(5);

    await backToCommand();
  });

  it("lays out a doubles party as both leads on the left, the bench on the right, then Cancel", async () => {
    game.override.battleStyle("double");
    await game.classicMode.startBattle(...SPECIES);
    const handler = await openParty();

    expect(game.scene.ui.getScreenText()?.groups).toEqual([
      { count: 2, columns: 1 },
      { count: 2, columns: 1 },
      { count: 1, columns: 1 },
    ]);
    expect(new Set(pressAndCheck(handler, presses)).size).toBe(5);

    await backToCommand();
  });

  it("puts the item-transfer toggle between the leads and the bench in singles, where the game's arrows reach it", async () => {
    game.override.battleStyle("single");
    await game.classicMode.startBattle(...SPECIES);
    const handler = await openItemManage();

    expect(game.scene.ui.getScreenText()?.groups).toEqual([
      { count: 1, columns: 1 },
      { count: 1, columns: 1 },
      { count: 3, columns: 1 },
      { count: 1, columns: 1 },
    ]);
    const drawn = pressAndCheck(handler, [...presses, Button.DOWN, Button.DOWN, Button.UP, Button.LEFT, Button.RIGHT]);
    expect(drawn).toContain(handler["partyDiscardModeButton"]["textBox"].text);

    await backToCommand();
  });

  it("puts the item-transfer toggle between the leads and the bench in doubles, where the game's arrows reach it", async () => {
    game.override.battleStyle("double");
    await game.classicMode.startBattle(...SPECIES);
    const handler = await openItemManage();

    expect(game.scene.ui.getScreenText()?.groups).toEqual([
      { count: 2, columns: 1 },
      { count: 1, columns: 1 },
      { count: 2, columns: 1 },
      { count: 1, columns: 1 },
    ]);
    const drawn = pressAndCheck(handler, [...presses, Button.DOWN, Button.DOWN, Button.UP, Button.LEFT, Button.RIGHT]);
    expect(drawn).toContain(handler["partyDiscardModeButton"]["textBox"].text);

    await backToCommand();
  });
});
