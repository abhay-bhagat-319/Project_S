import { Config } from "@remotion/cli/config";

process.env.LD_LIBRARY_PATH = `/tmp/al2023/lib:${process.env.LD_LIBRARY_PATH || ""}`;
Config.setEntryPoint("./src/index.ts");
Config.setPublicDir("./public");
Config.setBrowserExecutable(process.env.CHROME_PATH || "/tmp/chromium");
Config.overrideWebpackConfig((c) => {
  for (const rule of c.module!.rules!) {
    if (
      typeof rule === "object" &&
      rule !== null &&
      "test" in rule &&
      rule.test?.toString().includes("css") &&
      Array.isArray(rule.use)
    )
      rule.use.push({
        loader: require.resolve("@tailwindcss/webpack"),
        options: { base: __dirname + "/src" },
      });
  }
  return c;
});
Config.setCodec("h264");
Config.setPixelFormat("yuv420p");
Config.setCrf(15);
Config.setConcurrency(2);
