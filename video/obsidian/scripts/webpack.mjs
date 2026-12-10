import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url),
  root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export function webpackOverride(c) {
  for (const rule of c.module.rules) {
    if (rule.test?.toString().includes("css") && Array.isArray(rule.use))
      rule.use.push({
        loader: require.resolve("@tailwindcss/webpack"),
        options: { base: path.join(root, "src") },
      });
  }
  return c;
}
