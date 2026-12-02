import { fileURLToPath } from "node:url";
import { defineConfig, type PluginOption } from "vite";
import { sharedConfig } from "../../vite.config.ts";

/** Plugins for the web page build that have nothing to do in a terminal (an HTML shell, public JSON files) */
const WEB_ONLY_PLUGINS = new Set(["static-shell-plugin", "minify-public-json-files"]);

/*
 * Runs the terminal client (`vite-node`) and bundles it into one Node program (`vite build --ssr`).
 * The bundle takes every dependency in except jsdom, so Node never has to load the CommonJS ones
 * (crypto-js, ...) itself; jsdom stays outside because it reads its own files at runtime.
 */
// biome-ignore lint/style/noDefaultExport: required for Vite
export default defineConfig(async config => {
  const viteConfig = await sharedConfig(config);
  return {
    ...viteConfig,
    plugins: (viteConfig.plugins ?? []).filter(
      (plugin: PluginOption) => !(plugin && "name" in plugin && WEB_ONLY_PLUGINS.has(plugin.name)),
    ),
    publicDir: false,
    resolve: {
      ...viteConfig.resolve,
      alias: [{ find: /^vitest$/, replacement: fileURLToPath(new URL("./vitest-stub.ts", import.meta.url)) }],
    },
    ssr: { noExternal: true, external: ["jsdom"] },
  };
});
