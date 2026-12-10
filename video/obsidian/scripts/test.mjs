import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createRequire } from "node:module";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
await build({
  entryPoints: [path.join(root, "scripts/test.ts")],
  bundle: true,
  platform: "node",
  outfile: path.join(root, "out/tests.cjs"),
  logLevel: "error",
});
createRequire(import.meta.url)(path.join(root, "out/tests.cjs"));
