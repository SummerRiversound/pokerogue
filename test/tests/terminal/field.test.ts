import { Gender } from "#data/gender";
import { AbilityId } from "#enums/ability-id";
import { BattleType } from "#enums/battle-type";
import { BerryType } from "#enums/berry-type";
import { BiomeId } from "#enums/biome-id";
import { MoveId } from "#enums/move-id";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { StatusEffect } from "#enums/status-effect";
import { WeatherType } from "#enums/weather-type";
import type { ModifierTypeOption } from "#modifiers/modifier-type";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  describeEffects,
  describeField,
  describePicture,
  describeSideItems,
  describeStatus,
} from "../../../scripts/terminal/field";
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

  it("shows the info box's gender and EXP for your Pokémon, the foe's moves once used, and HP numbers only for yours", async () => {
    game.override.enemyMoveset(MoveId.GROWL).startingModifier([{ name: "EXP_SHARE" }]);
    await game.classicMode.startBattle(SpeciesId.BULBASAUR);
    const [, you] = describeField(game.scene);
    if (game.field.getPlayerPokemon().gender !== Gender.GENDERLESS) {
      expect(you.gender).toMatch(/^[♂♀]$/);
    }
    game.move.select(MoveId.GROWL);
    await game.toNextTurn();

    const [foe, yours] = describeField(game.scene);
    expect(foe.moves).toEqual([expect.stringMatching(/^Growl \d+\/40$/)]);
    expect(yours.exp).toBeGreaterThanOrEqual(0);
    expect(describeSideItems(game.scene).you).toContain("Exp. All");

    const frame: Frame = {
      status: [],
      field: [foe, yours],
      sideItems: describeSideItems(game.scene),
      log: [],
      options: [],
      details: [],
      waiting: false,
      footer: { kind: "notice", text: "" },
    };
    for (const look of LOOKS) {
      const drawn = stripAnsi(renderLook(look, frame, { ...labels, moves: "Moves" }, 80));
      expect(drawn, look).toMatch(/Moves: Growl \d+\/40/);
      expect(drawn, look).toContain(`${yours.hp}/${yours.maxHp}`);
      expect(drawn, look).not.toContain(`${foe.hp}/${foe.maxHp}`);
      expect(drawn, look).toContain("EXP");
      expect(drawn, look).toContain("Exp. All");
    }
  });

  it("shows a gender in the name once, as the info box does for Nidoran", async () => {
    await game.classicMode.startBattle(SpeciesId.NIDORAN_F);
    const [, you] = describeField(game.scene);
    expect(you.name).toBe("Nidoran");
    expect(you.gender).toMatch(/^[♂♀]$/);
  });

  it("splits a boss's HP bar into its segments", async () => {
    game.override.enemyHealthSegments(3);
    await game.classicMode.startBattle(SpeciesId.BULBASAUR);
    const [foe] = describeField(game.scene);
    expect(foe.segments).toBe(3);

    const frame: Frame = {
      status: [],
      field: [foe],
      log: [],
      options: [],
      details: [],
      waiting: false,
      footer: { kind: "notice", text: "" },
    };
    for (const look of LOOKS) {
      const bar = stripAnsi(renderLook(look, frame, labels, 80)).match(/[█░│]{10,}/)?.[0];
      expect(bar?.split("│"), look).toHaveLength(3);
    }
  });

  it("shows a trainer's Pokémon and yours only once each is sent out, as the game reveals them", async () => {
    game.override.battleType(BattleType.TRAINER);
    await game.classicMode.runToSummon(SpeciesId.BULBASAUR);
    // The trainer has appeared; neither side has thrown its Poké Ball yet
    expect(describeField(game.scene)).toEqual([]);

    await game.phaseInterceptor.to("SummonPhase");
    await game.phaseInterceptor.to("SummonPhase");
    expect(describeField(game.scene).map(row => row.foe)).toEqual([true, false]);
  });

  it("shows a wild Pokémon once it has appeared and yours once it is sent out", async () => {
    await game.classicMode.runToSummon(SpeciesId.BULBASAUR);
    expect(describeField(game.scene).map(row => row.foe)).toEqual([true]);

    await game.phaseInterceptor.to("SummonPhase");
    expect(describeField(game.scene).map(row => row.foe)).toEqual([true, false]);
  });

  it("names the Pokémon and item a mystery encounter's picture shows, left to right, in every look", async () => {
    game.override.startingWave(12).mysteryEncounterChance(100);
    await game.runToMysteryEncounter(MysteryEncounterType.FIGHT_OR_FLIGHT, [SpeciesId.BULBASAUR]);
    const encounter = game.scene.currentBattle.mysteryEncounter!;
    const guard = encounter.enemyPartyConfigs[0].pokemonConfigs![0].species.getName();
    const item = (encounter.misc as ModifierTypeOption).type.name;
    // The guarding Pokémon stands left of its item; your Pokémon is not sent out before the encounter's choice
    const picture = describePicture(game.scene);
    expect(picture).toEqual([guard, item]);

    const frame: Frame = {
      status: [],
      field: describeField(game.scene),
      picture,
      log: [],
      options: [],
      details: [],
      waiting: false,
      footer: { kind: "notice", text: "" },
    };
    for (const look of LOOKS) {
      expect(stripAnsi(renderLook(look, frame, labels, 80)), look).toContain(`${guard} · ${item}`);
    }
  });

  it.each([
    { item: "a Great Ball, whose icon key names no item", reward: { name: "GREAT_BALL" as const } },
    {
      item: "a Tera Shard, whose icon is made for its type",
      reward: { name: "TERA_SHARD" as const, type: PokemonType.WATER },
    },
    { item: "Relic Gold, whose icon the Gimmighoul tracker shares", reward: { name: "RELIC_GOLD" as const } },
  ])("names the item a mystery encounter's picture shows when it is $item", async ({ reward }) => {
    game.override.startingWave(12).mysteryEncounterChance(100).itemRewards([reward]);
    await game.runToMysteryEncounter(MysteryEncounterType.FIGHT_OR_FLIGHT, [SpeciesId.BULBASAUR]);
    const encounter = game.scene.currentBattle.mysteryEncounter!;
    const guard = encounter.enemyPartyConfigs[0].pokemonConfigs![0].species.getName();
    const item = encounter.misc as ModifierTypeOption;
    expect(item.type.id).toBe(reward.name);
    expect(describePicture(game.scene)).toEqual([guard, item.type.name]);
  });

  it("names the people a mystery encounter's picture shows, a person drawn for it alone by the line they speak", async () => {
    game.override.startingWave(12).mysteryEncounterChance(100);
    await game.runToMysteryEncounter(MysteryEncounterType.FIELD_TRIP, [SpeciesId.BULBASAUR]);
    expect(describePicture(game.scene)).toEqual(["Preschooler", "Preschooler", "Teacher"]);
  });

  it("names the biome on the top line before the wave and money, as the battle background shows it", async () => {
    game.override.startingBiome(BiomeId.PLAINS).startingWave(12);
    await game.classicMode.startBattle(SpeciesId.BULBASAUR);

    expect(describeStatus(game.scene)).toEqual(["Plains", "Wave 12", `₽${game.scene.money.toLocaleString()}`]);
  });
});
