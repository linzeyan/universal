import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

export default defineConfig(({ mode }) => ({
  base: "./",
  plugins: mode === "web" ? [] : [viteSingleFile()],
  build: {
    target: "es2022",
    outDir: mode === "web" ? "dist-web" : "dist",
    assetsInlineLimit: mode === "web" ? 0 : undefined,
  },
}));
