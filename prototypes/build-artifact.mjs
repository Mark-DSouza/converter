// Builds the prototype page as one self-contained HTML fragment for publishing
// as a claude.ai artifact (no query strings, no separate asset files there).
// Usage: node prototypes/build-artifact.mjs <out-dir>
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { build } from "vite";

const outDir = resolve(process.argv[2] ?? "prototypes/.artifact");

await build({
  configFile: false,
  root: "prototypes",
  base: "./",
  logLevel: "warn",
  build: {
    outDir,
    emptyOutDir: true,
    // Fonts become data: URIs inside the CSS.
    assetsInlineLimit: () => true,
    cssCodeSplit: false,
    modulePreload: false,
  },
});

const assets = join(outDir, "assets");
const read = (ext) => {
  const name = readdirSync(assets).find((f) => f.endsWith(ext));
  return readFileSync(join(assets, name), "utf8");
};
const css = read(".css");
const js = read(".js").replaceAll("</script", "<\\/script");

const html = readFileSync(join(outDir, "index.html"), "utf8");
const title = html.match(/<title>[\s\S]*?<\/title>/)[0];
const body = html
  .match(/<body>([\s\S]*)<\/body>/)[1]
  .replace(/<script type="module"[^>]*><\/script>/g, "")
  .trim();

const page = `${title}
<meta name="claude:viewport-fit-sides" content="cover">
<script>document.documentElement.dataset.d = "instrument";</script>
<style>${css}
:root { color-scheme: dark; }
</style>
${body}
<script type="module">${js}</script>
`;

writeFileSync(join(outDir, "converter-prototypes.html"), page);
console.log(`${join(outDir, "converter-prototypes.html")} ${(page.length / 1024).toFixed(0)} KB`);
