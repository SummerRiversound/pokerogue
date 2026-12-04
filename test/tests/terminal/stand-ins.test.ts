import { UiMode } from "#enums/ui-mode";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { addMissingSetters, measureFramelessSprites } from "../../../scripts/terminal/stand-ins";

describe("Terminal client - stand-in game objects", () => {
  it("lets the game call a setter a stand-in lacks, and keeps the ones it has", () => {
    class Stand {
      x = 0;
      setY(y: number) {
        this.x = y;
        return this;
      }
    }
    class Child extends Stand {}
    addMissingSetters(Stand);
    const sprite = new Child() as Child & Record<string, (...args: unknown[]) => unknown>;

    expect(sprite.setX(5)).toBe(sprite);
    expect(sprite.setFillStyle(0xffffff, 1)).toBe(sprite);
    sprite.setY(3);
    expect(sprite.x).toBe(3);
    expect(sprite).toBeInstanceOf(Stand);
    expect((sprite as Record<string, unknown>).notASetter).toBeUndefined();
  });

  it("opens the achievements, whose header icon is a sprite with no frame in a headless game", async () => {
    const game = new GameManager(new Phaser.Game({ type: Phaser.HEADLESS }));
    await game.runToTitle();
    measureFramelessSprites(Phaser.GameObjects.Sprite);

    await game.scene.ui.setOverlayMode(UiMode.ACHIEVEMENTS);

    expect(game.scene.ui.getScreenText()?.options?.length).toBeGreaterThan(0);
  });
});
