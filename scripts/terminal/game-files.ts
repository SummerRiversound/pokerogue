/*
 * The files the game fetches at runtime: its text (locales) and its data (assets).
 * From the repository they are the checked-out submodules. A release ships neither: it names the official
 * repositories and the commits it was built with, and each file is downloaded once from there and cached.
 */

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

/** Where a release downloads the game's files: the official repositories, at the commits the release was built with */
export interface GameDataSource {
  locales: { repo: string; commit: string };
  /** `files` lists the data files a checkout has; nothing else is downloaded, so no other data changes the game */
  assets: { repo: string; commit: string; files: string[] };
}

interface ReaderOptions {
  /** The folder holding `locales/` and `assets/` when run from the repository */
  root: string;
  /** Where downloaded files are kept between runs */
  cacheDir: string;
  source?: GameDataSource;
  /** @returns The file at the URL, or `undefined` when there is none; throws when it cannot be reached */
  download: (url: string) => Promise<Buffer | undefined>;
}

const readIfThere = async (file: string): Promise<Buffer | undefined> => {
  try {
    return await readFile(file);
  } catch {
    return;
  }
};

/**
 * @returns A reader for the path the game fetches (`locales/ko/common.json`, `exp-sprites.json`): the file's
 * contents, or `undefined` when there is no such file
 */
export function createGameFileReader({ root, cacheDir, source, download }: ReaderOptions) {
  // A file asked for again while it downloads (every move animation is the tackle one) waits for that download
  const pending = new Map<string, Promise<Buffer | undefined>>();
  const fetchOnce = (cached: string, url: string): Promise<Buffer | undefined> => {
    const running =
      pending.get(cached)
      ?? (async () => {
        const body = await download(url);
        if (body) {
          // Written aside and moved in place, so a run stopped mid-write leaves no half file behind
          await mkdir(dirname(cached), { recursive: true });
          await writeFile(`${cached}.part`, body);
          await rename(`${cached}.part`, cached);
        }
        return body;
      })().finally(() => pending.delete(cached));
    pending.set(cached, running);
    return running;
  };
  return async (path: string): Promise<Buffer | undefined> => {
    // Only the tackle animation is checked out; every move shows it
    const local = path.startsWith("locales/")
      ? path
      : join("assets", path.startsWith("battle-anims/") ? "battle-anims/tackle.json" : path);
    const checkedOut = await readIfThere(join(root, local));
    if (checkedOut || !source) {
      return checkedOut;
    }

    const [repo, commit, file] = path.startsWith("locales/")
      ? [source.locales.repo, source.locales.commit, path.slice("locales/".length)]
      : [source.assets.repo, source.assets.commit, local.slice("assets/".length)];
    if (!path.startsWith("locales/") && !source.assets.files.includes(file)) {
      return;
    }
    const cached = join(cacheDir, `${repo.replace("/", "_")}@${commit}`, file);
    const kept = await readIfThere(cached);
    if (kept) {
      return kept;
    }
    return fetchOnce(cached, `https://raw.githubusercontent.com/${repo}/${commit}/${file}`);
  };
}
