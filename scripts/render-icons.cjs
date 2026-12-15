// Rasterises the app icons from the SVG sources in public/. Run after changing the logo:
//   node scripts/render-icons.cjs
// Needs Playwright with Chromium (not a project dependency; `npx playwright install chromium` if missing).
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const pub = path.join(__dirname, "..", "public");
// Every icon is a plain opaque square PNG from the same full-bleed artwork, so it looks identical on iOS, Android,
// desktop installs and browser tabs (the OS adds its own rounded mask). The glyph sits inside the maskable safe zone.
const jobs = [
  // [source svg, output png, size]
  ["icons/logo-full.svg", "icons/favicon-32.png", 32],
  ["icons/logo-full.svg", "icons/icon-192.png", 192],
  ["icons/logo-full.svg", "icons/icon-512.png", 512],
  ["icons/logo-full.svg", "apple-touch-icon.png", 180],
];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const [src, out, size] of jobs) {
    const svg = fs.readFileSync(path.join(pub, src), "utf8");
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(
      `<style>html,body{margin:0;background:#1e7cf2}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
    );
    // Opaque output with no alpha channel, so no launcher can show a blank or white icon.
    await page.screenshot({ path: path.join(pub, out) });
    console.log("wrote", out);
  }
  await browser.close();
})();
