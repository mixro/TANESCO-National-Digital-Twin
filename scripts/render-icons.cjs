// Rasterises the app icons from the SVG sources in public/. Run after changing the logo:
//   node scripts/render-icons.cjs
// Needs Playwright with Chromium (not a project dependency; `npx playwright install chromium` if missing).
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const pub = path.join(__dirname, "..", "public");
const jobs = [
  // [source svg, output png, size]
  ["favicon.svg", "icons/favicon-32.png", 32],
  ["favicon.svg", "icons/icon-192.png", 192],
  ["favicon.svg", "icons/icon-512.png", 512],
  ["icons/logo-maskable.svg", "icons/icon-maskable-192.png", 192],
  ["icons/logo-maskable.svg", "icons/icon-maskable-512.png", 512],
  // iOS masks the icon itself, so the touch icon is full-bleed with no rounded corners.
  ["icons/logo-full.svg", "apple-touch-icon.png", 180],
];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const [src, out, size] of jobs) {
    const svg = fs.readFileSync(path.join(pub, src), "utf8");
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(
      `<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
    );
    await page.screenshot({ path: path.join(pub, out), omitBackground: true });
    console.log("wrote", out);
  }
  await browser.close();
})();
