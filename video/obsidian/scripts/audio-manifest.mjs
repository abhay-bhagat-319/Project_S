import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import fs from "node:fs";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
fs.mkdirSync(path.join(root, "out"), { recursive: true });
await build({
  entryPoints: [path.join(root, "src/audio-cues.ts")],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: path.join(root, "out/cues.cjs"),
});
const { audioCues, FPS, TOTAL_FRAMES } = createRequire(import.meta.url)(
  path.join(root, "out/cues.cjs"),
);
fs.writeFileSync(
  path.join(root, "out/audio-cues.json"),
  JSON.stringify(
    { fps: FPS, totalFrames: TOTAL_FRAMES, cues: audioCues },
    null,
    2,
  ),
);
console.log("Exported", audioCues.length, "frame-locked audio cues");
