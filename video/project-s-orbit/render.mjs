import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import chromium from "../node_modules/@sparticuz/chromium/build/index.js";
import puppeteer from "../node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js";
const root = path.resolve("video");
const server = http.createServer((req, res) => {
  let p = path.resolve(root, "." + decodeURIComponent(req.url.split("?")[0]));
  if (!p.startsWith(root + "/")) {
    res.writeHead(403).end();
    return;
  }
  fs.readFile(p, (err, b) => {
    if (err) {
      res.writeHead(404).end();
      return;
    }
    let ext = path.extname(p);
    res.setHeader(
      "Content-Type",
      {
        ".html": "text/html",
        ".js": "text/javascript",
        ".jpg": "image/jpeg",
        ".svg": "image/svg+xml",
      }[ext] || "application/octet-stream",
    );
    res.end(b);
  });
});
await new Promise((ok) => server.listen(8932, "127.0.0.1", ok));
process.env.LD_LIBRARY_PATH = "/tmp/al2023/lib";
const exec = await chromium.executablePath();
const browser = await puppeteer.launch({
  executablePath: exec,
  args: chromium.args,
  headless: true,
  defaultViewport: { width: 1920, height: 1080 },
  protocolTimeout: 180000,
});
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.error(e));
  await page.goto("http://127.0.0.1:8932/project-s-orbit/index.html");
  await page.waitForFunction("window.__READY", { timeout: 120000 });
  if (process.argv.includes("--stills")) {
    for (let t of [2, 8, 14, 19, 26, 29, 32, 38, 45, 55, 66, 79, 86, 91]) {
      await page.evaluate((t) => window.renderAt(t), t);
      await page.screenshot({
        path: `video/project-s-orbit/out/proof-${t}.png`,
      });
    }
  } else {
    let ff = spawn(
      process.env.FFMPEG || "ffmpeg",
      [
        "-y",
        "-f",
        "image2pipe",
        "-vcodec",
        "mjpeg",
        "-r",
        "30",
        "-i",
        "-",
        "-an",
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "18",
        "-color_range",
        "tv",
        "-vf",
        "scale=in_range=pc:out_range=tv,format=yuv420p",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        "video/project-s-orbit/project-s-orbit.mp4",
      ],
      { stdio: ["pipe", "inherit", "inherit"] },
    );
    let done = new Promise((ok, no) => {
      ff.on("error", no);
      ff.on("exit", (c) => (c ? no(Error("ffmpeg " + c)) : ok()));
    });
    let duration = await page.evaluate(() => window.DURATION);
    for (let f = 0; f < duration * 30; f++) {
      await page.evaluate((t) => window.renderAt(t), f / 30);
      let b = await page.screenshot({ type: "jpeg", quality: 96 });
      if (!ff.stdin.write(b))
        await new Promise((ok) => ff.stdin.once("drain", ok));
      if (f % 30 === 0) console.log("second", f / 30);
    }
    ff.stdin.end();
    await done;
  }
} finally {
  await browser.close();
  server.close();
}
