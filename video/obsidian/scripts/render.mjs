import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import {
  openBrowser,
  selectComposition,
  renderStill,
  renderMedia,
} from "@remotion/renderer";
import { prepareBrowser } from "./browser.mjs";
import { webpackOverride } from "./webpack.mjs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mode = process.argv[2] || "qa";
const range = process.argv[3]?.includes(":")
  ? process.argv[3].split(":").map(Number)
  : undefined;
const browserExecutable = await prepareBrowser();
const chromiumOptions = {
  gl: null,
  flags: { "disable-gpu": true },
  headless: true,
  enableMultiProcessOnLinux: true,
};
const serveUrl = await bundle({
  entryPoint: path.join(root, "src/index.ts"),
  publicDir: path.join(root, "public"),
  outDir: path.join(root, ".bundle", range ? `${range[0]}_${range[1]}` : mode),
  webpackOverride,
});
const browser = await openBrowser("chrome", {
  browserExecutable,
  chromiumOptions,
  chromeMode: "headless-shell",
});
try {
  const common = {
    serveUrl,
    puppeteerInstance: browser,
    browserExecutable,
    chromiumOptions,
    timeoutInMilliseconds: 120000,
  };
  const composition = await selectComposition({
    ...common,
    id: "ProjectSObsidian",
  });
  console.log(
    "Composition",
    composition.width,
    composition.height,
    composition.fps,
    composition.durationInFrames,
  );
  if (mode === "qa") {
    const frames = process.argv[3]
      ? process.argv[3].split(",").map(Number)
      : [
          120, 320, 440, 680, 860, 1000, 1180, 1390, 1490, 1740, 2060, 2210,
          2430, 2570, 2760, 3000,
        ];
    fs.mkdirSync(path.join(root, "qa-frames"), { recursive: true });
    for (const frame of frames) {
      await renderStill({
        ...common,
        composition,
        frame,
        output: path.join(root, "qa-frames", `${frame}.png`),
        imageFormat: "png",
      });
      console.log("Still", frame);
    }
  } else {
    const proxy = mode === "proxy" || mode === "bench";
    let last = -1;
    fs.mkdirSync(path.join(root, "out"), { recursive: true });
    await renderMedia({
      ...common,
      composition,
      outputLocation: path.join(
        root,
        "out",
        proxy
          ? "timing-proxy.mp4"
          : range
            ? `master_${range[0]}_${range[1]}.mp4`
            : "project_s_launch_silent.mp4",
      ),
      frameRange: range || (mode === "bench" ? [120, 179] : undefined),
      codec: "h264",
      pixelFormat: "yuv420p",
      crf: proxy ? 24 : 15,
      x264Preset: proxy ? "veryfast" : "fast",
      imageFormat: "jpeg",
      jpegQuality: proxy ? 88 : 98,
      scale: proxy ? 0.5 : 1,
      everyNthFrame: proxy ? 2 : 1,
      concurrency: range ? 1 : 2,
      muted: true,
      logLevel: "info",
      colorSpace: "bt709",
      ffmpegOverride: ({ args, type }) => {
        if (type !== "pre-stitcher") return args;
        // Remotion already supplies zscale(range=limited) for bt709.
        // Never append a second full→limited conversion: it lifts black.
        const result = [...args];
        result.splice(result.length - 1, 0, "-profile:v", "high");
        return result;
      },
      onProgress: (p) => {
        const v = Math.floor(p.progress * 100);
        if (v !== last) {
          console.log(`${mode} ${v}% frames=${p.renderedFrames}`);
          last = v;
        }
      },
    });
  }
} finally {
  await browser.close({ silent: true });
}
