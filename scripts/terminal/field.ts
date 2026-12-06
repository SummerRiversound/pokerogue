/*
 * The battle field as the game shows it around the Pokémon: each one's info box (name, gender, marks, level, HP,
 * EXP, status, types, stat stages), the held items and party-wide items in the modifier bars, the foe's moves seen
 * so far (the game's stats key flyout), and the effects the arena flyout lists.
 *
 * shortcut: the field is not described by `UI#getScreenText` yet, so it is read from the scene directly
 */

import type { BattleScene } from "#app/battle-scene";
import { getLevelRelExp } from "#data/exp";
import { getGenderSymbol } from "#data/gender";
import { getStatusEffectDescriptor } from "#data/status-effect";
import { BATTLE_STATS, getStatKey } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import type { EnemyPokemon, Pokemon } from "#field/pokemon";
import { modifierSortFunc, type PersistentModifier } from "#modifiers/modifier";
import { TargetSelectUiHandler } from "#ui/target-select-ui-handler";
import { getBiomeName } from "#utils/common";
import { getPokemonTypeLocaleKey } from "#utils/i18n";
import i18next from "i18next";
import { displayWidth, type FieldRow } from "./looks";

/** A stat stage as the game counts it, signed: `+1`, `-2` */
const signed = (stage: number) => (stage > 0 ? `+${stage}` : `${stage}`);

/** An item as its modifier bar icon shows it: its name, and its stack when more than one */
const itemText = (item: PersistentModifier) =>
  item.stackCount > 1 ? `${item.type.name} ×${item.stackCount}` : item.type.name;

/**
 * The marks the info box draws by the name as icons: shiny (★), a fusion (⇄), a foe already caught (◓), and the
 * Tera type once it has Terastallized
 */
function marksOf(pokemon: Pokemon, scene: BattleScene): string[] {
  const caught = !pokemon.isPlayer() && !!scene.gameData.dexData[pokemon.species.speciesId]?.caughtAttr;
  return [
    ...(pokemon.isShiny() ? ["★"] : []),
    ...(pokemon.isFusion(true) ? ["⇄"] : []),
    ...(caught ? ["◓"] : []),
    ...(pokemon.isTerastallized
      ? [i18next.t("fightUiHandler:teraHover", { type: i18next.t(getPokemonTypeLocaleKey(pokemon.getTeraType())) })]
      : []),
  ];
}

/** How far a player's Pokémon is through its level, as its EXP bar shows it, from 0 to 1 */
function expRatio(pokemon: Pokemon): number {
  const levelExp = getLevelRelExp(pokemon.level + 1, pokemon.species.growthRate);
  return levelExp > 0 ? Math.min(1, pokemon.levelExp / levelExp) : 0;
}

/** The foe's moves seen so far, with the PP left, as the stats key's flyout lists them */
function revealedMoves(pokemon: Pokemon): string[] {
  // Typed loosely: the flyout keeps its texts to itself, and they are stand-ins in a headless game
  const flyout = (pokemon.getBattleInfo() as any)?.flyoutMenu;
  const texts: { text?: string }[] = flyout?.flyoutText ?? [];
  // A move not seen yet shows as ???, which says nothing here
  return texts.map(text => text?.text?.replace(/\s+/g, " ").trim() ?? "").filter(text => text && text !== "???");
}

/**
 * Describe the Pokémon on the field whose info boxes the game shows, foes first as the game places them above your
 * side. A Pokémon's info box appears as the game reveals it: a wild one's with the line saying it appeared, a sent-out
 * one's as its Poké Ball opens (after the send-out line), and goes as it faints, is caught or is called back.
 */
export function describeField(scene: BattleScene): FieldRow[] {
  // While a move's target is chosen, the game flashes the targeted Pokémon and bobs its info box
  const handler = scene.ui.getHandler();
  const targeted = handler instanceof TargetSelectUiHandler ? handler.getHighlightedTargets() : [];
  return scene
    .getField(true)
    .filter(pokemon => pokemon.isOnField() && pokemon.getBattleInfo()?.visible)
    .sort((a, b) => Number(a.isPlayer()) - Number(b.isPlayer()))
    .map(pokemon => {
      const foe = !pokemon.isPlayer();
      const marks = marksOf(pokemon, scene);
      const moves = foe ? revealedMoves(pokemon) : [];
      const bossSegments = foe ? (pokemon as EnemyPokemon).bossSegments : 0;
      const segments = bossSegments > 1 ? bossSegments : 0;
      const gender = getGenderSymbol(pokemon.summonData.illusion?.gender ?? pokemon.gender);
      return {
        foe,
        // The info box draws the gender as a mark of its own, so a name that carries one (Nidoran♀) drops it
        name: pokemon.getNameToRender().replace(/[♂♀]/g, ""),
        ...(gender ? { gender } : {}),
        ...(marks.length > 0 ? { marks } : {}),
        level: pokemon.level,
        hp: pokemon.hp,
        maxHp: pokemon.getMaxHp(),
        ...(segments ? { segments } : {}),
        ...(foe ? {} : { exp: expRatio(pokemon) }),
        ...(pokemon.status && pokemon.status.effect !== StatusEffect.NONE
          ? { status: getStatusEffectDescriptor(pokemon.status.effect) }
          : {}),
        types: pokemon.getTypes({ useIllusion: true }).map(type => i18next.t(getPokemonTypeLocaleKey(type))),
        stages: BATTLE_STATS.filter(stat => pokemon.getStatStage(stat) !== 0).map(
          stat => `${i18next.t(getStatKey(stat))} ${signed(pokemon.getStatStage(stat))}`,
        ),
        items: pokemon.getHeldItems().map(itemText),
        ...(moves.length > 0 ? { moves } : {}),
        ...(targeted.includes(pokemon) ? { targeted: true } : {}),
      };
    });
}

/** Each side's items that belong to no one Pokémon (charms, lures, the EXP Share), as its modifier bar shows them */
export function describeSideItems(scene: BattleScene): { you: string[]; foe: string[] } {
  const side = (player: boolean) =>
    scene
      .findModifiers(
        item => (item as PersistentModifier).isIconVisible() && !(item as { pokemonId?: number }).pokemonId,
        player,
      )
      .sort(modifierSortFunc)
      .map(item => itemText(item as PersistentModifier));
  return { you: side(true), foe: side(false) };
}

/**
 * The top line's status during a run: the biome, which the game shows only as the battle background (so a biome
 * change would otherwise go unseen), then the wave and the money
 */
export const describeStatus = (scene: BattleScene): string[] => [
  getBiomeName(scene.arena.biomeId),
  `${i18next.t("menu:wave")} ${scene.currentBattle.waveIndex}`,
  `₽${scene.money.toLocaleString()}`,
];

/**
 * What a mystery encounter's picture shows on the foes' side of the field (the Pokémon, people and items on it), while
 * the game shows it: from the encounter's start through its options, until it is hidden or a battle takes its place
 */
export function describePicture(scene: BattleScene): string[] {
  const picture = scene.currentBattle?.mysteryEncounter?.introVisuals;
  return picture && scene.field.getIndex(picture) > -1 ? picture.getShownNames() : [];
}

/** The effects on the field (weather, terrain, each side's), as the arena flyout lists them */
export const describeEffects = (scene: BattleScene): string[] => scene.arenaFlyout?.getEffectLines() ?? [];

/** How wide the widest status name is in the game's language, so the field can keep room for one */
export const widestStatus = (): number =>
  Math.max(
    ...[
      StatusEffect.POISON,
      StatusEffect.TOXIC,
      StatusEffect.PARALYSIS,
      StatusEffect.SLEEP,
      StatusEffect.FREEZE,
      StatusEffect.BURN,
    ].map(effect => displayWidth(getStatusEffectDescriptor(effect))),
  );
