/*
 * Browser storage kept in a JSON file, shaped like Web Storage: stored keys are the object's own enumerable
 * properties (the game checks `Object.hasOwn(localStorage, key)`), and the methods live on its prototype.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export function createFileStorage(path: string): Storage {
  let stored: Record<string, string> = Object.create(null);
  try {
    Object.assign(stored, JSON.parse(readFileSync(path, "utf8")));
  } catch {
    // No save yet
  }
  const persist = () => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(stored));
  };

  const methods = {
    get length() {
      return Object.keys(stored).length;
    },
    key: (index: number) => Object.keys(stored)[index] ?? null,
    getItem: (key: string) => (key in stored ? stored[key] : null),
    setItem(key: string, value: string) {
      stored[key] = String(value);
      persist();
    },
    removeItem(key: string) {
      delete stored[key];
      persist();
    },
    clear() {
      stored = Object.create(null);
      persist();
    },
  };

  // The proxy's target only carries the prototype; every own property comes from the stored map.
  // As in a browser, a stored key never hides a method of the same name
  return new Proxy(Object.create(methods), {
    get: (target, key, receiver) =>
      typeof key === "string" && !(key in target) && key in stored ? stored[key] : Reflect.get(target, key, receiver),
    set: (_target, key, value) => {
      methods.setItem(String(key), value);
      return true;
    },
    deleteProperty: (_target, key) => {
      methods.removeItem(String(key));
      return true;
    },
    has: (target, key) => (typeof key === "string" && key in stored) || key in target,
    ownKeys: () => Object.keys(stored),
    getOwnPropertyDescriptor: (_target, key) =>
      typeof key === "string" && key in stored
        ? { value: stored[key], writable: true, enumerable: true, configurable: true }
        : undefined,
    defineProperty: (_target, key, descriptor) => {
      methods.setItem(String(key), descriptor.value);
      return true;
    },
  }) as Storage;
}
