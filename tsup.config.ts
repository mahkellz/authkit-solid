import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["cjs", "esm"],
  dts: false, // declarations are emitted by `tsc -p tsconfig.build.json`
  splitting: false,
  sourcemap: true,
  clean: true,
  // The library has no JSX, so no Solid compiler is needed to build it.
  external: ["solid-js", "@workos-inc/authkit-js"],
});
