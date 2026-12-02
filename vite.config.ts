import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";
import tsConfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  server: {
    host: "0.0.0.0",
    port: 3000,
    strictPort: true,
  },
  plugins: [
    tsConfigPaths(),
    tailwindcss(),
    tanstackStart({
      // Preserve the custom SSR wrapper in src/server.ts.
      server: { entry: "server" },
    }),
    viteReact(),
    // The previous build targeted Cloudflare Workers; retain that deployment target.
    nitro({ preset: "cloudflare_module" }),
  ],
});
