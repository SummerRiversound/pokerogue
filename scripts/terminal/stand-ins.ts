/*
 * The test harness's stand-ins for Phaser's game objects implement only the setters the tests reach. In the client
 * the game's tweens run their callbacks, which reach more (a Poké Ball's `setX` during a catch, the IV chart's
 * `setTo`); nothing is drawn, so a setter a stand-in lacks does nothing.
 */

/** Matches the name of a Phaser setter: `set` and a capital letter */
const SETTER = /^set[A-Z]/;

/** Give each class a do-nothing setter, returning its object as Phaser's setters do, for every one it lacks */
export function addMissingSetters(...classes: (abstract new (...args: any[]) => object)[]): void {
  for (const { prototype } of classes) {
    const parent = Object.getPrototypeOf(prototype) ?? Object.prototype;
    const fallback = new Proxy(parent, {
      get: (target, key, receiver) =>
        typeof key === "string" && SETTER.test(key) && !(key in target)
          ? function (this: object) {
              return this;
            }
          : Reflect.get(target, key, receiver),
    });
    Object.setPrototypeOf(prototype, fallback);
  }
}

/**
 * A Phaser sprite the game builds itself (`new Phaser.GameObjects.Sprite`, as the achievements header's key icon is)
 * has no frame in a headless game, so reading or setting its display size throws. Such a sprite measures 0, as the
 * stand-ins do, and setting its size does nothing.
 */
export function measureFramelessSprites(sprite: { prototype: object }): void {
  for (const key of ["displayWidth", "displayHeight"]) {
    let owner: object | null = sprite.prototype;
    while (owner && !Object.hasOwn(owner, key)) {
      owner = Object.getPrototypeOf(owner);
    }
    const size = owner && Object.getOwnPropertyDescriptor(owner, key);
    if (!size?.get) {
      continue;
    }
    Object.defineProperty(sprite.prototype, key, {
      configurable: true,
      get(this: { frame?: unknown }) {
        return this.frame ? size.get?.call(this) : 0;
      },
      set(this: { frame?: unknown }, value: number) {
        if (this.frame) {
          size.set?.call(this, value);
        }
      },
    });
  }
}
