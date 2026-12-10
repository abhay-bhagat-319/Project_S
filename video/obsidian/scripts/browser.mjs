import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import zlib from "node:zlib";
import { pipeline } from "node:stream/promises";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import chromium from "@sparticuz/chromium";
const require = createRequire(import.meta.url);
export async function prepareBrowser() {
  const dir = path.join(os.tmpdir(), "al2023");
  if (!fs.existsSync(path.join(dir, "lib/libnspr4.so"))) {
    fs.mkdirSync(dir, { recursive: true });
    const archive = path.resolve(
      path.dirname(require.resolve("@sparticuz/chromium")),
      "../bin/al2023.tar.br",
    );
    const tar = spawn("tar", ["xf", "-", "-C", dir], {
      stdio: ["pipe", "inherit", "inherit"],
    });
    const done = new Promise((ok, no) => {
      tar.on("error", no);
      tar.on("exit", (c) => (c ? no(Error(`tar: ${c}`)) : ok()));
    });
    await pipeline(
      fs.createReadStream(archive),
      zlib.createBrotliDecompress(),
      tar.stdin,
    );
    await done;
  }
  process.env.LD_LIBRARY_PATH = `${dir}/lib:${process.env.LD_LIBRARY_PATH || ""}`;
  return process.env.CHROME_PATH || (await chromium.executablePath());
}
if (process.argv[1]?.endsWith("browser.mjs"))
  console.log(await prepareBrowser());
