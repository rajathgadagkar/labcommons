import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
  root: resolve(__dirname),
  base: "./",
  publicDir: resolve(__dirname, "public"),
  build: {
    outDir: resolve(__dirname, "dist"),
    emptyOutDir: true,
    target: "es2022",
    rollupOptions: {
      preserveEntrySignatures: "strict",
      input: {
        index: resolve(__dirname, "index.html"),
        "site-actions": resolve(__dirname, "src/site-actions.ts"),
        "bridge/bridge-actions": resolve(__dirname, "src/bridge-actions.ts"),
      },
      output: {
        entryFileNames: (chunk) => {
          if (chunk.name === "site-actions") return "site-actions.js";
          if (chunk.name === "bridge/bridge-actions") return "bridge/bridge-actions.js";
          return "assets/[name]-[hash].js";
        },
        chunkFileNames: "assets/[name]-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]",
      },
    },
  },
});
