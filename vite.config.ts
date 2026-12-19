import { defineConfig } from "vite";

// Relative base so the built site works from any sub-path (e.g. GitHub Pages /<repo>/).
export default defineConfig({
    base: "./",
    build: { outDir: "dist", emptyOutDir: true },
});
