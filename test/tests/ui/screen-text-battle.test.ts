import { settings } from "#app/global-settings-manager";
import { allMoves } from "#data/data-lists";
import { Gender, getGenderSymbol } from "#data/gender";
import { AbilityId } from "#enums/ability-id";
import { BattlerTagType } from "#enums/battler-tag-type";
import { Button } from "#enums/buttons";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { GameManager } from "#test/framework/game-manager";
import type { BattleMessageUiHandler } from "#ui/battle-message-ui-handler";
import type { CommandUiHandler } from "#ui/command-ui-handler";
import type { FightUiHandler } from "#ui/fight-ui-handler";
import type { TargetSelectUiHandler } from "#ui/target-select-ui-handler";
import { describeMoveInfo, type ScreenText } from "#ui/ui-handler";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { describeField } from "../../../scripts/terminal/field";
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

const COMMANDS = ["Fight", "Ball", "Pokémon", "Run"];

describe("UI - battle screen text", () => {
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
      .moveset([MoveId.TACKLE, MoveId.GROWL, MoveId.SPLASH])
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH);
  });

  /** Press each button and check the drawn cursor against what the game highlights; returns every drawn cursor */
  const pressAndCheck = (presses: Button[], highlighted: () => string): string[] =>
    presses.map(button => {
      game.scene.ui.processInput(button);
      const drawn = drawnCursor(game.scene.ui.getScreenText()) ?? "";
      // A cell exactly as wide as its text runs into the next cell's text, so match the start
      expect(
        drawn.startsWith(highlighted()),
        `after ${Button[button]}: drew "${drawn}", game shows "${highlighted()}"`,
      ).toBe(true);
      return drawn;
    });

  /**
   * After a move that needs a target is chosen, run on into the target selection, do `act` there (which must end
   * with Enter or Esc), then run on to the next command menu.
   * The target selection only runs inside the harness's prompt callback, so a failure there is caught and
   * rethrown here, after leaving the menu so the run can go on.
   */
  const inTargetSelect = async (act: () => void): Promise<void> => {
    let failure: unknown;
    game.onNextPrompt("SelectTargetPhase", UiMode.TARGET_SELECT, () => {
      try {
        act();
      } catch (error) {
        failure = error;
        game.scene.ui.processInput(Button.CANCEL);
      }
    });
    await game.phaseInterceptor.to("CommandPhase");
    if (failure) {
      throw failure;
    }
    expect(game.scene.ui.mode).toBe(UiMode.COMMAND);
  };

  /** Choose the move at `index` from the command menu */
  const chooseMove = (index: number) => {
    game.scene.ui.processInput(Button.ACTION);
    for (let i = 0; i < index; i++) {
      game.scene.ui.processInput(Button.RIGHT);
    }
    game.scene.ui.processInput(Button.ACTION);
  };

  const commandFieldIndex = () => (game.scene.ui.getHandler() as CommandUiHandler)["fieldIndex"];

  describe("command menu", () => {
    /** What the command menu highlights, read from its cursor image, which the game hides to light the Terastallize button */
    const commandHighlighted = (): string => {
      const handler = game.scene.ui.getHandler() as CommandUiHandler;
      const cursorObj = handler["cursorObj"]!;
      if (!cursorObj.visible) {
        expect(handler.canTera()).toBe(true);
        return "Terastallize";
      }
      return COMMANDS[(cursorObj.y > 8 ? 2 : 0) + (cursorObj.x > 0 ? 1 : 0)];
    };

    // Every arrow from every command and from the Terastallize button, including moves that go nowhere
    const presses = [
      Button.LEFT,
      Button.UP,
      Button.DOWN,
      Button.RIGHT,
      Button.RIGHT,
      Button.RIGHT,
      Button.UP,
      Button.DOWN,
      Button.DOWN,
      Button.LEFT,
      Button.DOWN,
      Button.LEFT,
      Button.RIGHT,
      Button.DOWN,
      Button.RIGHT,
      Button.UP,
      Button.LEFT,
    ];

    it("keeps the two-by-two box when the Terastallize button is hidden", async () => {
      game.override.battleStyle("single");
      await game.classicMode.startBattle(SpeciesId.PIKACHU);

      expect(game.scene.ui.getScreenText()?.groups).toEqual([{ count: 4, columns: 2 }]);
      const drawn = pressAndCheck(presses, commandHighlighted);
      expect(new Set(drawn).size).toBe(4);
    });

    it("puts the Terastallize button left of Fight, with a hole under it, in singles", async () => {
      game.override.battleStyle("single").startingModifier([{ name: "TERA_ORB" }]);
      await game.classicMode.startBattle(SpeciesId.PIKACHU);

      const screen = game.scene.ui.getScreenText();
      expect(screen?.groups).toEqual([{ count: 6, columns: 3 }]);
      expect(screen?.options?.slice(1)).toEqual(["Fight", "Ball", "", "Pokémon", "Run"]);
      expect(screen?.options?.[0]).toMatch(/Terastallized$/);

      const drawn = pressAndCheck(presses, () => {
        const highlighted = commandHighlighted();
        return highlighted === "Terastallize" ? "Electric Terastallized" : highlighted;
      });
      expect(new Set(drawn).size).toBe(5);
    });

    it("draws each doubles Pokémon's own cursor, the second's Terastallize button included", async () => {
      game.override.battleStyle("double").startingModifier([{ name: "TERA_ORB" }]);
      await game.classicMode.startBattle(SpeciesId.PIKACHU, SpeciesId.BULBASAUR);
      const highlighted = (type: string) => () => {
        const lit = commandHighlighted();
        return lit === "Terastallize" ? `${type} Terastallized` : lit;
      };
      expect(new Set(pressAndCheck(presses, highlighted("Electric"))).size).toBe(5);

      // The first Pokémon uses Tackle on the left foe; then the second chooses
      chooseMove(0);
      await inTargetSelect(() => game.scene.ui.processInput(Button.ACTION));
      expect(commandFieldIndex()).toBe(1);

      expect(game.scene.ui.getScreenText()?.groups).toEqual([{ count: 6, columns: 3 }]);
      expect(new Set(pressAndCheck(presses, highlighted("Grass"))).size).toBe(5);
    });
  });

  describe("move menu", () => {
    /** What the move menu highlights, read from where its cursor image sits in the two-by-two box */
    const moveHighlighted = (): string => {
      const handler = game.scene.ui.getHandler() as FightUiHandler;
      const cursorObj = handler["cursorObj"]!;
      const index = (cursorObj.y > -31 ? 2 : 0) + (cursorObj.x > 13 ? 1 : 0);
      return game.scene.getPlayerField()[handler["fieldIndex"]].getMoveset()[index]?.getName() ?? "-";
    };

    const presses = [
      Button.LEFT,
      Button.UP,
      Button.RIGHT,
      Button.RIGHT,
      Button.UP,
      Button.DOWN,
      Button.DOWN,
      Button.RIGHT,
      Button.LEFT,
      Button.LEFT,
      Button.DOWN,
      Button.UP,
      Button.RIGHT,
      Button.DOWN,
      Button.UP,
      Button.LEFT,
    ];

    it("lays the four moves out two by two, empty slots included", async () => {
      game.override.battleStyle("single");
      await game.classicMode.startBattle(SpeciesId.PIKACHU);
      game.scene.ui.processInput(Button.ACTION);

      // Leaving the move menu open crashes the next test's scene reset, even after a failure
      onTestFinished(() => {
        game.scene.ui.processInput(Button.CANCEL);
      });
      const screen = game.scene.ui.getScreenText();
      expect(screen?.groups).toEqual([{ count: 4, columns: 2 }]);
      expect(screen?.options).toEqual(["Tackle PP 35/35", "Growl PP 40/40", "Splash PP 40/40", "-"]);
      expect(new Set(pressAndCheck(presses, moveHighlighted)).size).toBe(4);
    });

    it("shows the highlighted move's type, category, power, accuracy and description, drawn in every look", async () => {
      game.override.battleStyle("single");
      await game.classicMode.startBattle(SpeciesId.PIKACHU);
      game.scene.ui.processInput(Button.ACTION);
      onTestFinished(() => {
        game.scene.ui.processInput(Button.CANCEL);
      });

      const tackle = game.scene.ui.getScreenText();
      expect(tackle?.details?.[0]).toBe("Normal · Physical · Power 40 · Accuracy 100");
      expect(tackle?.details).toContain(allMoves[MoveId.TACKLE].effect);
      game.scene.ui.processInput(Button.RIGHT);
      const growl = game.scene.ui.getScreenText();
      expect(growl?.details?.[0]).toBe("Normal · Status · Power --- · Accuracy 100");

      for (const look of LOOKS) {
        const frame = {
          status: [],
          field: [],
          log: [],
          options: growl?.options ?? [],
          details: growl?.details ?? [],
          waiting: false,
          footer: { kind: "notice", text: "" } as const,
        };
        const drawn = stripAnsi(renderLook(look, frame, labels, 80));
        expect(drawn, look).toContain("Normal · Status · Power --- · Accuracy 100");
        // A description longer than a line is wrapped, never cut
        expect(drawn.replace(/[\s│║]+/g, ""), look).toContain(allMoves[MoveId.GROWL].effect.replace(/\s+/g, ""));
      }
    });

    it("says first, before it is chosen, why the highlighted move cannot be used", async () => {
      game.override.battleStyle("single");
      await game.classicMode.startBattle(SpeciesId.PIKACHU);
      game.field.getPlayerPokemon().addTag(BattlerTagType.TAUNT, 4);
      game.scene.ui.processInput(Button.ACTION);
      onTestFinished(() => {
        game.scene.ui.processInput(Button.CANCEL);
      });

      // Tackle can still be used; Growl, a status move, cannot after the taunt
      expect(game.scene.ui.getScreenText()?.details?.[0]).toBe("Normal · Physical · Power 40 · Accuracy 100");
      game.scene.ui.processInput(Button.RIGHT);
      const growl = game.scene.ui.getScreenText();
      expect(growl?.details?.[0]).toBe("Pikachu can’t use Growl after the taunt!");
      expect(growl?.details?.[1]).toBe("Normal · Status · Power --- · Accuracy 100");
    });

    it("keeps the two-by-two box when opened from the Terastallize button", async () => {
      game.override.battleStyle("single").startingModifier([{ name: "TERA_ORB" }]);
      await game.classicMode.startBattle(SpeciesId.PIKACHU);
      game.scene.ui.processInput(Button.LEFT);
      game.scene.ui.processInput(Button.ACTION);
      await vi.waitFor(() => expect(game.scene.ui.mode).toBe(UiMode.FIGHT));

      onTestFinished(() => {
        game.scene.ui.processInput(Button.CANCEL);
      });
      expect(game.scene.ui.getScreenText()?.groups).toEqual([{ count: 4, columns: 2 }]);
      expect(new Set(pressAndCheck(presses, moveHighlighted)).size).toBe(4);
    });
  });

  describe("target selection", () => {
    /** Give every Pokémon on the field a name of its own, so the drawn cursor tells them apart */
    const nameField = () => {
      const names = ["AllyLeft", "AllyRight", "FoeLeft", "FoeRight"];
      game.scene.getField().forEach((pokemon, i) => {
        pokemon.nickname = btoa(names[i]);
      });
    };

    /** What the game highlights: the Pokémon it flashes */
    const targetHighlighted = (): string => {
      const handler = game.scene.ui.getHandler() as TargetSelectUiHandler;
      return handler["targetsHighlighted"]
        .map(pokemon => `${pokemon.getNameToRender()}${getGenderSymbol(pokemon.gender)} Lv.${pokemon.level}`)
        .join(", ");
    };

    const presses = [
      Button.RIGHT,
      Button.RIGHT,
      Button.LEFT,
      Button.LEFT,
      Button.UP,
      Button.DOWN,
      Button.DOWN,
      Button.LEFT,
      Button.RIGHT,
      Button.UP,
      Button.RIGHT,
      Button.DOWN,
      Button.UP,
      Button.LEFT,
    ];

    /** The options' names, without the gender and level each one is followed by */
    const optionNames = (screen: ScreenText | undefined) =>
      screen?.options?.map(option => option.replace(/[♂♀]? Lv\.\d+(?=,|$)/g, ""));

    it("places foes on top and allies below, left and right as on the field, for each doubles Pokémon", async () => {
      game.override.battleStyle("double");
      await game.classicMode.startBattle(SpeciesId.PIKACHU, SpeciesId.BULBASAUR);
      nameField();

      // Tackle reaches both foes and the ally; the user's own spot is a hole
      chooseMove(0);
      await inTargetSelect(() => {
        const screen = game.scene.ui.getScreenText();
        expect(screen?.groups).toEqual([{ count: 4, columns: 2 }]);
        expect(optionNames(screen)).toEqual(["FoeLeft", "FoeRight", "", "AllyRight"]);
        expect(new Set(pressAndCheck(presses, targetHighlighted)).size).toBe(3);
        game.scene.ui.processInput(Button.ACTION);
      });
      expect(commandFieldIndex()).toBe(1);

      chooseMove(0);
      await inTargetSelect(() => {
        expect(optionNames(game.scene.ui.getScreenText())).toEqual(["FoeLeft", "FoeRight", "AllyLeft", ""]);
        expect(new Set(pressAndCheck(presses, targetHighlighted)).size).toBe(3);
        game.scene.ui.processInput(Button.CANCEL);
      });
    });

    it("names each target as its info box does and the move it is for, and marks it on the field", async () => {
      game.override.battleStyle("double").enemyLevel(7);
      await game.classicMode.startBattle(SpeciesId.PIKACHU, SpeciesId.BULBASAUR);
      // Two foes of one species, told apart by gender and level
      const [left, right] = game.scene.getEnemyField();
      left.gender = Gender.FEMALE;
      right.gender = Gender.MALE;
      right.level = 6;

      chooseMove(0);
      await inTargetSelect(() => {
        const screen = game.scene.ui.getScreenText();
        expect(screen?.options?.slice(0, 2)).toEqual([`${left.name}♀ Lv.7`, `${right.name}♂ Lv.6`]);
        expect(screen?.details).toEqual([`Tackle · ${describeMoveInfo(allMoves[MoveId.TACKLE], PokemonType.NORMAL)}`]);
        // The field marks the Pokémon the game flashes, and follows the cursor
        const marked = () => describeField(game.scene).filter(row => row.targeted);
        expect(marked().map(row => row.level)).toEqual([7]);
        game.scene.ui.processInput(Button.RIGHT);
        expect(marked().map(row => row.level)).toEqual([6]);
        game.scene.ui.processInput(Button.CANCEL);
      });
      expect(describeField(game.scene).some(row => row.targeted)).toBe(false);
    });

    it("shows a move that hits every target as one choice the arrows cannot change", async () => {
      game.override.battleStyle("double");
      await game.classicMode.startBattle(SpeciesId.PIKACHU, SpeciesId.BULBASAUR);
      nameField();

      // Growl hits both foes
      chooseMove(1);
      await inTargetSelect(() => {
        const screen = game.scene.ui.getScreenText();
        expect(optionNames(screen)).toEqual(["FoeLeft, FoeRight"]);
        expect(screen?.groups).toBeUndefined();
        pressAndCheck(presses, targetHighlighted);
        game.scene.ui.processInput(Button.CANCEL);
      });
    });
  });

  it("names each stat in the level-up window, its increase and then its total, and closes with the window", async () => {
    settings.update("display", "showStatsOnLevelUp", true);
    await game.classicMode.startBattle(SpeciesId.BULBASAUR);
    const handler = game.scene.ui.getMessageHandler() as BattleMessageUiHandler;
    const { stats } = game.field.getPlayerPokemon();

    void handler.promptLevelUpStats(
      0,
      stats.map(stat => stat - 2),
      false,
    );
    expect(handler.getScreenText()?.details).toEqual([
      "Max. HP +2 · Attack +2 · Defense +2 · Sp. Atk +2 · Sp. Def +2 · Speed +2",
    ]);

    handler.processInput(Button.ACTION);
    expect(handler.getScreenText()?.details?.[0]).toBe(
      `Max. HP ${stats[0]} · Attack ${stats[1]} · Defense ${stats[2]} · Sp. Atk ${stats[3]} · Sp. Def ${stats[4]} · Speed ${stats[5]}`,
    );

    handler.processInput(Button.ACTION);
    expect(handler.getScreenText()?.details).toBeUndefined();
  });
});
