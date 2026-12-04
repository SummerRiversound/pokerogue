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
