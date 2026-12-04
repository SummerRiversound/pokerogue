/*
 * The battle field as the game shows it around the Pokémon: each one's info box (name, level, HP, status, types,
 * stat stages), the held items in the modifier bars, and the effects the arena flyout lists.
 *
 * shortcut: the field is not described by `UI#getScreenText` yet, so it is read from the scene directly
 */

import type { BattleScene } from "#app/battle-scene";
import { getStatusEffectDescriptor } from "#data/status-effect";
import { BATTLE_STATS, getStatKey } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import { getPokemonTypeLocaleKey } from "#utils/i18n";
import i18next from "i18next";
import type { FieldRow } from "./looks";

/** A stat stage as the game counts it, signed: `+1`, `-2` */
const signed = (stage: number) => (stage > 0 ? `+${stage}` : `${stage}`);

/** Describe the Pokémon on the field, foes first as the game places them above your side */
export function describeField(scene: BattleScene): FieldRow[] {
  return [...scene.getField(true)]
    .sort((a, b) => Number(a.isPlayer()) - Number(b.isPlayer()))
    .map(pokemon => ({
      foe: !pokemon.isPlayer(),
      name: pokemon.getNameToRender(),
      level: pokemon.level,
      hp: pokemon.hp,
      maxHp: pokemon.getMaxHp(),
      ...(pokemon.status && pokemon.status.effect !== StatusEffect.NONE
        ? { status: getStatusEffectDescriptor(pokemon.status.effect) }
        : {}),
      types: pokemon.getTypes({ useIllusion: true }).map(type => i18next.t(getPokemonTypeLocaleKey(type))),
      stages: BATTLE_STATS.filter(stat => pokemon.getStatStage(stat) !== 0).map(
        stat => `${i18next.t(getStatKey(stat))} ${signed(pokemon.getStatStage(stat))}`,
      ),
      items: pokemon
        .getHeldItems()
        .map(item => (item.stackCount > 1 ? `${item.type.name} ×${item.stackCount}` : item.type.name)),
    }));
}

/** The effects on the field (weather, terrain, each side's), as the arena flyout lists them */
export const describeEffects = (scene: BattleScene): string[] => scene.arenaFlyout?.getEffectLines() ?? [];
