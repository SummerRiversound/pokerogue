/*
 * The browser the game expects, recreated in Node for the terminal client.
 * Import this before anything that loads Phaser or the game.
 */

import { appendFileSync, mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { JSDOM } from "jsdom";
import { createFileStorage } from "./file-storage";

// Phaser and the game log constantly from the moment they load; only the screen belongs on the terminal,
// so errors go to a file and the rest is dropped
export const errorLog = join(homedir(), ".pokerogue-term", "errors.log");
mkdirSync(dirname(errorLog), { recursive: true });
for (const level of ["log", "info", "debug", "warn"] as const) {
  console[level] = () => {};
}
console.error = (...args: unknown[]) => appendFileSync(errorLog, `${args.map(String).join(" ")}\n`);

const { window } = new JSDOM("<!doctype html><html><body><div id='app'></div></body></html>", {
  url: "http://localhost/",
  pretendToBeVisual: true,
});

// Expose the window's globals the way a browser does, without replacing what Node already has
const g = globalThis as any;
for (const key of Object.getOwnPropertyNames(window)) {
  if (!(key in g)) {
    try {
      g[key] = window[key];
    } catch {
      // Some window properties cannot be copied; the game does not use them
    }
  }
}
for (const key of ["window", "self", "document", "navigator"]) {
  Object.defineProperty(g, key, {
    value: key === "window" || key === "self" ? window : window[key],
    configurable: true,
  });
}

// Set on both the Node global and the window, since the game reaches for them either way
const setGlobal = (key: string, value: unknown) => {
  g[key] = value;
  (window as any)[key] = value;
};
setGlobal(
  "FontFace",
  class {
    family: string;
    constructor(family: string) {
      this.family = family;
    }
    load() {
      return Promise.resolve(this);
    }
  },
);
setGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
Object.defineProperty(document, "fonts", { value: { add() {} }, configurable: true });
navigator.getGamepads = () => [];
// Nothing is ever drawn, so a canvas only has to accept calls: any drawing method is a no-op
const imageData = (width = 1, height = 1) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) });
const canvasContext: Record<string | symbol, unknown> = {
  measureText: () => ({ width: 0 }),
  getImageData: (_x: number, _y: number, width: number, height: number) => imageData(width, height),
  createImageData: (width: number, height: number) => imageData(width, height),
};
window.HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
  return new Proxy(canvasContext, {
    get: (target, key) => (key === "canvas" ? this : (target[key] ?? (() => {}))),
    set: (target, key, value) => {
      target[key] = value;
      return true;
    },
  });
} as any;

// Serve the files the game fetches straight from the repository: translations from `locales`, data from `assets`
setGlobal("fetch", async (input: string | URL | Request): Promise<Response> => {
  const url = new URL(input instanceof Request ? input.url : String(input), "http://localhost/");
  const path = decodeURIComponent(url.pathname).replace(/^\//, "");
  // Only the tackle animation is checked out; every move shows it
  const file = path.startsWith("locales/")
    ? path
    : join("assets", path.startsWith("battle-anims/") ? "battle-anims/tackle.json" : path);
  try {
    return new Response(await readFile(file), { status: 200 });
  } catch {
    return new Response("", { status: 404 });
  }
});

// Keep the game's browser storage (settings, saves) in a file so a run survives a restart
const storage = createFileStorage(
  process.env.POKEROGUE_TERM_SAVE ?? join(homedir(), ".pokerogue-term", "local-storage.json"),
);
Object.defineProperty(g, "localStorage", { value: storage, configurable: true });
Object.defineProperty(window, "localStorage", { value: storage, configurable: true });

/**
 * The language asked for: `POKEROGUE_TERM_LANG`, else the language part of `LANG`, else English. The game reads its
 * language from storage as it loads (`prLang`, which its language setting writes), and some screens translate their
 * text once, when their code loads (the settings rows), so it is stored here, before any game code runs.
 */
export const wantedLanguage = process.env.POKEROGUE_TERM_LANG ?? process.env.LANG?.split(/[_.]/)[0] ?? "en";
storage.setItem("prLang", wantedLanguage);
