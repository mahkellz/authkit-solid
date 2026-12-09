import { defineConfig } from "vitest/config";
import solid from "@solidjs/vite-plugin";

export default defineConfig({
  plugins: [solid({ refresh: false })],
  test: {
    environment: "jsdom",
    globals: true,
  },
});
