import { globalScene } from "#app/global-scene";
import { SubstituteTag } from "#data/battler-tags";
import { allMoves } from "#data/data-lists";
import { getGenderSymbol } from "#data/gender";
import { BattlerIndex } from "#enums/battler-index";
import { Button } from "#enums/buttons";
import type { MoveId } from "#enums/move-id";
import type { Pokemon } from "#field/pokemon";
import type { ModifierBar } from "#modifiers/modifier";
import { getMoveTargets } from "#moves/move-utils";
import type { TargetSelectCallback } from "#types/ui-types";
import { describeMoveInfo, type ScreenText, UiHandler } from "#ui/ui-handler";
import { fixedInt } from "#utils/common";

export class TargetSelectUiHandler extends UiHandler {
  private fieldIndex: number;
  private move: MoveId;
  private targetSelectCallback: TargetSelectCallback;
  private cursor0: number; // associated with BattlerIndex.PLAYER
  private cursor1: number; // associated with BattlerIndex.PLAYER_2

  private isMultipleTargets = false;
  private targets: BattlerIndex[];
  private targetsHighlighted: Pokemon[];
  private targetFlashTween: Phaser.Tweens.Tween | null;
  private enemyModifiers: ModifierBar;
  private targetBattleInfoMoveTween: Phaser.Tweens.Tween[] = [];

  constructor() {
    super();

    this.cursor = -1;
  }

  setup(): void {}

  show(
    args: [fieldIndex: number, moveId: MoveId, callback: TargetSelectCallback, defaultTargets?: BattlerIndex[]],
  ): boolean {
    if (args.length < 3) {
      return false;
    }

    super.show(args);

    [this.fieldIndex, this.move, this.targetSelectCallback] = args;
    const user = globalScene.getPlayerField()[this.fieldIndex];

    const moveTargets = getMoveTargets(user, this.move);
    this.targets = moveTargets.targets;
    this.isMultipleTargets = moveTargets.multiple;

    if (this.targets.length === 0) {
      return false;
    }

    this.enemyModifiers = globalScene.getModifierBar(true);

    // If default targets are specified, use them instead
    // TODO: This logic should emphatically _not_ be done inside a UI handler
    const defaultTargets = args[3];
    if (defaultTargets && defaultTargets.length > 0 && this.targets.includes(defaultTargets[0])) {
      this.setCursor(defaultTargets[0]);
      return true;
    }

    if (this.fieldIndex === BattlerIndex.PLAYER) {
      this.resetCursor(this.cursor0, user);
    } else if (this.fieldIndex === BattlerIndex.PLAYER_2) {
      this.resetCursor(this.cursor1, user);
    }
    return true;
  }

  /**
   * Determines what value to assign the main cursor based on the previous turn's target or the user's status
   * @param cursorN the cursor associated with the user's field index
   * @param user the Pokemon using the move
   */
  resetCursor(cursorN: number, user: Pokemon): void {
    if (
      cursorN != null
      && ([BattlerIndex.PLAYER, BattlerIndex.PLAYER_2].includes(cursorN) || user.summonData.waveTurnCount === 1)
    ) {
      // Reset cursor on the first turn of a fight or if an ally was targeted last turn
      cursorN = -1;
    }
    this.setCursor(this.targets.includes(cursorN) ? cursorN : this.targets[0]);
  }

  processInput(button: Button): boolean {
    const ui = this.getUi();

    let success = false;

    if (button === Button.ACTION || button === Button.CANCEL) {
      const targetIndexes: BattlerIndex[] = this.isMultipleTargets ? this.targets : [this.cursor];
      this.targetSelectCallback(button === Button.ACTION ? targetIndexes : []);
      success = true;
      if (this.fieldIndex === BattlerIndex.PLAYER) {
        if (this.cursor0 == null || this.cursor0 !== this.cursor) {
          this.cursor0 = this.cursor;
        }
      } else if (this.fieldIndex === BattlerIndex.PLAYER_2 && (this.cursor1 == null || this.cursor1 !== this.cursor)) {
        this.cursor1 = this.cursor;
      }
    } else if (this.isMultipleTargets) {
      success = false;
    } else {
      switch (button) {
        case Button.UP:
          if (this.cursor < BattlerIndex.ENEMY && this.targets.findIndex(t => t >= BattlerIndex.ENEMY) > -1) {
            success = this.setCursor(this.targets.find(t => t >= BattlerIndex.ENEMY)!); // TODO: is the bang correct here?
          }
          break;
        case Button.DOWN:
          if (this.cursor >= BattlerIndex.ENEMY && this.targets.findIndex(t => t < BattlerIndex.ENEMY) > -1) {
            success = this.setCursor(this.targets.find(t => t < BattlerIndex.ENEMY)!); // TODO: is the bang correct here?
          }
          break;
        case Button.LEFT:
          if (this.cursor % 2 && this.targets.findIndex(t => t === this.cursor - 1) > -1) {
            success = this.setCursor(this.cursor - 1);
          }
          break;
        case Button.RIGHT:
          if (!(this.cursor % 2) && this.targets.findIndex(t => t === this.cursor + 1) > -1) {
            success = this.setCursor(this.cursor + 1);
          }
          break;
      }
    }

    if (success) {
      ui.playSelect();
    }

    return success;
  }

  setCursor(cursor: number): boolean {
    const singleTarget = globalScene.getField()[cursor];
    const multipleTargets = this.targets.map(index => globalScene.getField()[index]);

    this.targetsHighlighted = this.isMultipleTargets ? multipleTargets : [singleTarget];

    const ret = super.setCursor(cursor);

    if (this.targetFlashTween) {
      this.targetFlashTween.stop();
      for (const pokemon of multipleTargets) {
        pokemon.setAlpha(pokemon.getTag(SubstituteTag) ? 0.5 : 1);
        this.highlightItems(pokemon.id, 1);
      }
    }

    this.targetFlashTween = globalScene.tweens.add({
      targets: this.targetsHighlighted,
      key: { start: 1, to: 0.25 },
      loop: -1,
      loopDelay: 150,
      duration: fixedInt(450),
      ease: "Sine.easeInOut",
      yoyo: true,
      onUpdate: t => {
        for (const target of this.targetsHighlighted) {
          target.setAlpha(t.getValue() ?? 1);
          this.highlightItems(target.id, t.getValue() ?? 1);
        }
      },
    });

    if (this.targetBattleInfoMoveTween.length > 0) {
      this.targetBattleInfoMoveTween.filter(t => t !== undefined).forEach(tween => tween.stop());
      for (const pokemon of multipleTargets) {
        pokemon.getBattleInfo().resetY();
      }
    }

    const targetsBattleInfo = this.targetsHighlighted.map(target => target.getBattleInfo());

    targetsBattleInfo.map(info => {
      this.targetBattleInfoMoveTween.push(
        globalScene.tweens.add({
          targets: [info],
          y: { start: info.getBaseY(), to: info.getBaseY() + 1 },
          loop: -1,
          duration: fixedInt(250),
          ease: "Linear",
          yoyo: true,
        }),
      );
    });
    return ret;
  }

  /** @returns The Pokémon the game flashes as the move's target, while this screen is shown */
  getHighlightedTargets(): readonly Pokemon[] {
    return this.active ? this.targetsHighlighted : [];
  }

  /**
   * Describes the targets as the game places them, each named as its info box names it (gender and level too, so two
   * of one species are told apart), and the move they are for, which the move menu showed a moment before
   */
  override getScreenText(): ScreenText {
    const field = globalScene.getField();
    // The info box draws the gender as a mark of its own, so a name that carries one (Nidoran♀) drops it
    const name = (pokemon: Pokemon | undefined) =>
      pokemon
        ? `${pokemon.getNameToRender().replace(/[♂♀]/g, "")}${getGenderSymbol(pokemon.summonData.illusion?.gender ?? pokemon.gender)} Lv.${pokemon.level}`
        : "";
    const move = allMoves[this.move];
    const user = globalScene.getPlayerField()[this.fieldIndex];
    const details = move && user ? [`${move.name} · ${describeMoveInfo(move, user.getMoveType(move))}`] : [];
    if (this.isMultipleTargets) {
      // Every target is chosen at once and the arrows do nothing, so there is one choice
      return { options: [this.targets.map(t => name(field[t])).join(", ")], cursor: 0, details };
    }
    // Foes on top, allies below, each side left to right as on the field; spots the move cannot reach are holes.
    // Up/Down jump to the first target of the other side, which may sit in the other column
    const positions = [BattlerIndex.ENEMY, BattlerIndex.ENEMY_2, BattlerIndex.PLAYER, BattlerIndex.PLAYER_2];
    return {
      options: positions.map(p => (this.targets.includes(p) ? name(field[p]) : "")),
      cursor: positions.indexOf(this.cursor),
      groups: [{ count: 4, columns: 2 }],
      details,
    };
  }

  eraseCursor() {
    if (this.targetFlashTween) {
      this.targetFlashTween.stop();
      this.targetFlashTween = null;
    }

    for (const pokemon of this.targetsHighlighted) {
      pokemon.setAlpha(pokemon.getTag(SubstituteTag) ? 0.5 : 1);
      this.highlightItems(pokemon.id, 1);
    }

    if (this.targetBattleInfoMoveTween.length > 0) {
      this.targetBattleInfoMoveTween.filter(t => t !== undefined).forEach(tween => tween.stop());
      this.targetBattleInfoMoveTween = [];
    }
    for (const pokemon of this.targetsHighlighted) {
      pokemon.getBattleInfo().resetY();
    }
  }

  private highlightItems(targetId: number, val: number): void {
    const targetItems = this.enemyModifiers.getAll("name", targetId.toString());
    for (const item of targetItems as Phaser.GameObjects.Container[]) {
      item.setAlpha(val);
    }
  }

  clear() {
    super.clear();
    this.eraseCursor();
  }
}
