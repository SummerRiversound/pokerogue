/*
 * The browser the game expects, recreated in Node for the terminal client.
 * Import this before anything that loads Phaser or the game.
 */

import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { createFileStorage } from "./file-storage";
import { createGameFileReader, type GameDataSource } from "./game-files";
import { stopLoading } from "./loading";

// Node's own fetch, kept before the game's stand-in below replaces it
const download = globalThis.fetch.bind(globalThis);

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

// Serve the files the game fetches: from the repository's `locales` and `assets`, or in a release (which ships
// neither, only `data-source.json` beside the bundle) downloaded once from the official repositories
const sourceFile = fileURLToPath(new URL("./data-source.json", import.meta.url));
const source: GameDataSource | undefined = existsSync(sourceFile)
  ? JSON.parse(readFileSync(sourceFile, "utf8"))
  : undefined;
const readGameFile = createGameFileReader({
  root: process.cwd(),
  cacheDir: join(homedir(), ".pokerogue-term", "data"),
  ...(source ? { source } : {}),
  download: async url => {
    const response = await download(url);
    if (response.status === 404) {
      return;
    }
    if (!response.ok) {
      throw new Error(`${url}: HTTP ${response.status}`);
    }
    return Buffer.from(await response.arrayBuffer());
  },
});
setGlobal("fetch", async (input: string | URL | Request): Promise<Response> => {
  const url = new URL(input instanceof Request ? input.url : String(input), "http://localhost/");
  const path = decodeURIComponent(url.pathname).replace(/^\//, "");
  try {
    const body = await readGameFile(path);
    return body ? new Response(body, { status: 200 }) : new Response("", { status: 404 });
  } catch (error) {
    // The first run of a release has nothing cached; without a connection the game cannot start
    stopLoading();
    console.error(error);
    process.stderr.write(
      "게임 데이터를 받지 못했어요. 처음 실행할 때는 인터넷 연결이 필요해요.\n"
        + "Could not download the game data. The first run needs an internet connection.\n",
    );
    process.exit(1);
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
