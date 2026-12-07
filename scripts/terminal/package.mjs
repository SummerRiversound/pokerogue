/*
 * Build the release package of the terminal client: a folder and a zip that run with Node alone.
 *   npm run term:package -- <version>
 * Layout: game/ (the bundle, its chunks and data-source.json), node_modules/ (jsdom, the one dependency the bundle
 * leaves outside), start scripts, README.txt and LICENSE. The game's text and data are not shipped: data-source.json
 * names the official repositories and the commits of the checked-out locales and assets, and the client downloads
 * each file from there on first use (game-files.ts).
 */

import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const version = process.argv[2];
if (!version || !/^\d+\.\d+\.\d+/.test(version)) {
  console.error("Usage: npm run term:package -- <version>, e.g. 0.1.0");
  process.exit(1);
}

const run = (command, args, options = {}) => {
  const result = spawnSync(command, args, { stdio: "inherit", ...options });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
};

/** @returns The official repository (`owner/name`) and commit of a checked-out submodule, which must be clean */
const checkout = folder => {
  const git = args => spawnSync("git", ["-C", folder, ...args], { encoding: "utf8" }).stdout.trim();
  if (git(["status", "--porcelain", "--untracked-files=no"])) {
    console.error(`${folder} has local changes; a release can only name a commit the official repository has`);
    process.exit(1);
  }
  const repo = /github\.com[/:](.+?)(\.git)?$/.exec(git(["remote", "get-url", "origin"]))?.[1];
  return { repo, commit: git(["rev-parse", "HEAD"]) };
};

run(process.execPath, ["scripts/terminal/start.mjs", "--build-only"]);

const name = `pokerogue-term-${version}`;
const out = join("dist", "release", name);
rmSync(join("dist", "release"), { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// The bundle's chunks sit in its own `assets` folder, apart from the game data's `assets`
cpSync("dist/terminal/play.js", join(out, "game", "play.js"));
cpSync("dist/terminal/assets", join(out, "game", "assets"), { recursive: true });
// The data files a checkout has (as in the README's sparse checkout), apart from the repository's own config
const assetFiles = readdirSync("assets", { recursive: true })
  .map(file => String(file).replaceAll("\\", "/"))
  .filter(
    file => file.endsWith(".json") && !file.includes(".git/") && !["package.json", "tsconfig.json"].includes(file),
  );
writeFileSync(
  join(out, "game", "data-source.json"),
  `${JSON.stringify({ locales: checkout("locales"), assets: { ...checkout("assets"), files: assetFiles } }, null, 2)}\n`,
);
cpSync("LICENSE", join(out, "LICENSE"));
cpSync("scripts/terminal/release", out, { recursive: true });

const root = JSON.parse(readFileSync("package.json", "utf8"));
const jsdom = JSON.parse(readFileSync("node_modules/jsdom/package.json", "utf8")).version;
writeFileSync(
  join(out, "package.json"),
  `${JSON.stringify(
    {
      name: "pokerogue-term",
      version,
      private: true,
      type: "module",
      engines: { node: root.engines.node },
      dependencies: { jsdom },
    },
    null,
    2,
  )}\n`,
);
run("npm", ["install", "--omit=dev", "--no-package-lock", "--no-audit", "--no-fund"], { cwd: out });

const zip = join("dist", "release", `${name}.zip`);
run("zip", ["-qr", `${name}.zip`, name], { cwd: join("dist", "release") });
if (!existsSync(zip)) {
  console.error(`No zip was made at ${zip}`);
  process.exit(1);
}
console.log(`Made ${zip}`);
