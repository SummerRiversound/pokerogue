/*
 * Build the release package of the terminal client: a folder and a zip that run with Node alone.
 *   npm run term:package -- <version>
 * Layout: game/ (the bundle and its chunks), locales/ and assets/ (read at runtime from the working folder),
 * node_modules/ (jsdom, the one dependency the bundle leaves outside), start scripts, README.txt and LICENSE.
 */

import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

run(process.execPath, ["scripts/terminal/start.mjs", "--build-only"]);

const name = `pokerogue-term-${version}`;
const out = join("dist", "release", name);
rmSync(join("dist", "release"), { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// The bundle's chunks sit in its own `assets` folder, apart from the game data's `assets`
cpSync("dist/terminal/play.js", join(out, "game", "play.js"));
cpSync("dist/terminal/assets", join(out, "game", "assets"), { recursive: true });
const noGit = source => !source.split(/[\\/]/).includes(".git");
cpSync("locales", join(out, "locales"), { recursive: true, filter: noGit });
cpSync("assets", join(out, "assets"), { recursive: true, filter: noGit });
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
