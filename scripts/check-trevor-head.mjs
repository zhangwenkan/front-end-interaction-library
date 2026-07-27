import { chromium } from "playwright";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(__dirname, "../.cache/trevor-src/runtime-shot.png");
const url = process.env.URL || "http://127.0.0.1:3456/demos/trevor-head";

const chromePath =
  process.env.CHROME_PATH ||
  `${process.env.LOCALAPPDATA}\\ms-playwright\\chromium-1223\\chrome-win64\\chrome.exe`;
const browser = await chromium.launch({
  headless: true,
  executablePath: chromePath,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

const logs = [];
page.on("console", (msg) => {
  const text = msg.text();
  logs.push(`[${msg.type()}] ${text}`);
  if (/TrevorHead|error|WebGL|THREE|failed|incomplete/i.test(text)) {
    console.log("CONSOLE", msg.type(), text);
  }
});
page.on("pageerror", (err) => {
  console.log("PAGEERROR", err.message);
  logs.push(`[pageerror] ${err.message}`);
});
page.on("requestfailed", (req) => {
  console.log("REQFAIL", req.url(), req.failure()?.errorText);
});

await page.goto(url, { waitUntil: "networkidle", timeout: 60000 });
await page.waitForTimeout(6500);
await page.screenshot({ path: out, fullPage: false });
console.log("screenshot", out);

// dump data attrs
const state = await page.evaluate(() => {
  const host = document.querySelector("[data-mounted]");
  const canvas = document.querySelector("canvas");
  return {
    mounted: host?.getAttribute("data-mounted"),
    ready: host?.getAttribute("data-ready"),
    trevorInit: canvas?.dataset?.trevorInit,
    canvasW: canvas?.width,
    canvasH: canvas?.height,
  };
});
console.log("state", state);
console.log("--- logs ---");
logs.slice(0, 80).forEach((l) => console.log(l));
await browser.close();
