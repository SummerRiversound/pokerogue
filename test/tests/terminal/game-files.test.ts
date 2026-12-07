import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGameFileReader, type GameDataSource } from "../../../scripts/terminal/game-files";

const source: GameDataSource = {
  locales: { repo: "pagefaultgames/pokerogue-locales", commit: "abc" },
  assets: { repo: "pagefaultgames/pokerogue-assets", commit: "def", files: ["exp-sprites.json"] },
};

describe("Terminal client - the game's text and data files", () => {
  let dir: string;
  let downloads: string[];
  const download = async (url: string) => {
    downloads.push(url);
    return url.endsWith("missing.json") ? undefined : Buffer.from(`from ${url}`);
  };

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "term-files-"));
    downloads = [];
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("reads the checked-out locales and assets when there is no download source, as when run from the repository", async () => {
    mkdirSync(join(dir, "locales", "ko"), { recursive: true });
    mkdirSync(join(dir, "assets", "battle-anims"), { recursive: true });
    writeFileSync(join(dir, "locales", "ko", "common.json"), "local ko");
    writeFileSync(join(dir, "assets", "battle-anims", "tackle.json"), "tackle");
    const read = createGameFileReader({ root: dir, cacheDir: join(dir, "cache"), download });

    expect(String(await read("locales/ko/common.json"))).toBe("local ko");
    // Only the tackle animation is checked out; every move shows it
    expect(String(await read("battle-anims/ember.json"))).toBe("tackle");
    expect(await read("exp-sprites.json")).toBeUndefined();
    expect(downloads).toEqual([]);
  });

  it("downloads a missing file once from the official repositories at the pinned commit, then reads it from the cache", async () => {
    const read = createGameFileReader({ root: dir, cacheDir: join(dir, "cache"), source, download });

    expect(String(await read("locales/ko/common.json"))).toBe(
      "from https://raw.githubusercontent.com/pagefaultgames/pokerogue-locales/abc/ko/common.json",
    );
    expect(String(await read("exp-sprites.json"))).toBe(
      "from https://raw.githubusercontent.com/pagefaultgames/pokerogue-assets/def/exp-sprites.json",
    );
    await read("locales/ko/common.json");
    expect(downloads).toHaveLength(2);
    // A new reader (the next launch) finds the cache without downloading
    const later = createGameFileReader({ root: dir, cacheDir: join(dir, "cache"), source, download });
    expect(String(await later("exp-sprites.json"))).toContain("pokerogue-assets/def/exp-sprites.json");
    expect(downloads).toHaveLength(2);
  });

  it("downloads only the game data files a checkout has, so no other data (sprites) changes how the game runs", async () => {
    const read = createGameFileReader({ root: dir, cacheDir: join(dir, "cache"), source, download });

    expect(await read("images/pokemon/25.json")).toBeUndefined();
    expect(await read("locales/ko/missing.json")).toBeUndefined();
    expect(downloads).toEqual([
      "https://raw.githubusercontent.com/pagefaultgames/pokerogue-locales/abc/ko/missing.json",
    ]);
  });

  it("keeps no half-written file in the cache when a download fails", async () => {
    const failing = async () => {
      throw new Error("offline");
    };
    const read = createGameFileReader({ root: dir, cacheDir: join(dir, "cache"), source, download: failing });

    await expect(read("exp-sprites.json")).rejects.toThrow("offline");
    const retry = createGameFileReader({ root: dir, cacheDir: join(dir, "cache"), source, download });
    const cache = join(dir, "cache");
    const cached = existsSync(cache) ? readdirSync(cache, { recursive: true }).map(String) : [];
    expect(cached.filter(file => file.endsWith(".json"))).toEqual([]);
    expect(String(await retry("exp-sprites.json"))).toContain("exp-sprites.json");
  });

  it("downloads a file once when the game asks for it several times at once (every move animation is the tackle one)", async () => {
    const tackle: GameDataSource = { ...source, assets: { ...source.assets, files: ["battle-anims/tackle.json"] } };
    const read = createGameFileReader({ root: dir, cacheDir: join(dir, "cache"), source: tackle, download });

    const bodies = await Promise.all(["battle-anims/ember.json", "battle-anims/tackle.json"].map(read));
    expect(bodies.map(String)).toEqual([
      expect.stringContaining("tackle.json"),
      expect.stringContaining("tackle.json"),
    ]);
    expect(downloads).toHaveLength(1);
  });
});
