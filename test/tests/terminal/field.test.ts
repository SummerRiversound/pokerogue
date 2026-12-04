import { AbilityId } from "#enums/ability-id";
import { BerryType } from "#enums/berry-type";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { StatusEffect } from "#enums/status-effect";
import { WeatherType } from "#enums/weather-type";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { describeEffects, describeField } from "../../../scripts/terminal/field";
import { type Frame, LOOKS, renderLook, stripAnsi } from "../../../scripts/terminal/looks";

const labels = { title: "", battle: "", log: "", message: "", actions: "", you: "You", foe: "Foe", next: "" };

describe("Terminal client - the battle field", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .ability(AbilityId.BALL_FETCH)
      .moveset([MoveId.GROWL])
      .statusEffect(StatusEffect.POISON)
      .startingHeldItems([{ name: "BERRY", type: BerryType.SITRUS }])
      .weather(WeatherType.RAIN)
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH);
  });

  it("shows each Pokémon's types, status, stat stages and held items, and the weather, in every look", async () => {
    await game.classicMode.startBattle(SpeciesId.BULBASAUR);
    game.move.select(MoveId.GROWL);
    await game.toNextTurn();

    const [foe, you] = describeField(game.scene);
    expect(foe).toMatchObject({ foe: true, types: ["Water"], stages: ["Attack -1"], items: [] });
    expect(you).toMatchObject({ foe: false, types: ["Grass", "Poison"], stages: [], items: ["Sitrus Berry"] });
    expect(you.status).toBeTruthy();
    const effects = describeEffects(game.scene);
    expect(effects.join(" ")).toContain("Rain");

    const frame: Frame = {
      status: [],
      field: [foe, you],
      effects,
      log: [],
      options: [],
      details: [],
      waiting: false,
      footer: { kind: "notice", text: "" },
    };
    for (const look of LOOKS) {
      const drawn = stripAnsi(renderLook(look, frame, labels, 80));
      expect(drawn, look).toContain("Grass·Poison");
      expect(drawn, look).toContain("Water");
      expect(drawn, look).toContain("Attack -1");
      expect(drawn, look).toContain("Sitrus Berry");
      expect(drawn, look).toContain(you.status);
      expect(drawn, look).toContain("Rain");
    }
  });
});
