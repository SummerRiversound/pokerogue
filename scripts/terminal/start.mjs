/*
 * Start the terminal client from its bundle, bundling first when the bundle is missing or older than the code.
 * The bundle starts in about 2 seconds; running the TypeScript sources directly (`npm run term:dev`) takes about 10.
 */

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const bundle = "dist/terminal/play.js";
/** Everything that goes into the bundle; locales and assets are read at runtime, so they are not here */
const sources = ["src", "scripts/terminal", "test/framework", "test/mocks", "vite.config.ts", "package.json"];

const newestChange = () =>
  Math.max(
    ...sources.flatMap(source =>
      statSync(source).isDirectory()
        ? readdirSync(source, { recursive: true }).map(file => statSync(join(source, String(file))).mtimeMs)
        : [statSync(source).mtimeMs],
    ),
  );

if (!existsSync(bundle) || statSync(bundle).mtimeMs < newestChange()) {
  const korean = (process.env.POKEROGUE_TERM_LANG ?? process.env.LANG ?? "").startsWith("ko");
  process.stdout.write(
    korean ? "코드가 바뀌어 게임을 다시 묶고 있어요…\n" : "Bundling the game after a code change…\n",
  );
  const build = spawnSync(
    "npx",
    [
      "vite",
      "build",
      "--config",
      "scripts/terminal/vite.config.ts",
      "--ssr",
      "scripts/terminal/play.ts",
      "--outDir",
      "dist/terminal",
    ],
    { env: { ...process.env, VITE_BYPASS_LOGIN: "1" }, encoding: "utf8" },
  );
  if (build.status !== 0) {
    process.stderr.write(`${build.stdout}${build.stderr}`);
    process.exit(build.status ?? 1);
  }
}

// `--build-only` stops here, for the release package (`package.mjs`)
if (process.argv.includes("--build-only")) {
  process.exit(0);
}

const game = spawnSync(process.execPath, [bundle], { stdio: "inherit" });
process.exit(game.status ?? 1);
