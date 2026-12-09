// The CommonJS entry needs a .d.cts twin of the ESM declaration entry.
import { copyFileSync } from "node:fs";
copyFileSync("dist/index.d.ts", "dist/index.d.cts");
