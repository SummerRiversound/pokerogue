import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { sharedConfig } from "../../vite.config.ts";

// biome-ignore lint/style/noDefaultExport: required for Vite
export default defineConfig(async config => {
  const viteConfig = await sharedConfig(config);
  return {
    ...viteConfig,
    resolve: {
      ...viteConfig.resolve,
      alias: [{ find: /^vitest$/, replacement: fileURLToPath(new URL("./vitest-stub.ts", import.meta.url)) }],
    },
  };
});
