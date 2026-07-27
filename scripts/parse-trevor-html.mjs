import fs from "fs";

const html = fs.readFileSync(
  new URL("../.cache/trevor-src/home.html", import.meta.url),
  "utf8",
);
console.log("len", html.length);

const assets = [...html.matchAll(/<(script|link)[^>]+>/gi)]
  .map((m) => m[0])
  .filter((s) =>
    /app\.js|main\.css|vercel|schunk|\.js|\.css|three|gsap|rive|spline|lottie|pixi/i.test(
      s,
    ),
  );
console.log("---assets---");
assets.forEach((s) => console.log(s.slice(0, 300)));

console.log("canvas", (html.match(/<canvas/gi) || []).length);
console.log("iframe", (html.match(/<iframe[^>]*>/gi) || []).slice(0, 10));

const nine = [...html.matchAll(/.{0,120}trevor-nine.{0,200}/gi)];
console.log("nine mentions", nine.length);
nine.slice(0, 20).forEach((m) =>
  console.log("NINE", m[0].replace(/\s+/g, " ").slice(0, 280)),
);

const classes = [...html.matchAll(/class="([^"]+)"/g)].map((m) => m[1]);
const interest = [...new Set(classes)].filter((c) =>
  /head|brain|eye|hero|portrait|skull|face|pupil|cut|slice|mind|object|prop|canvas|webgl|tour|half/i.test(
    c,
  ),
);
console.log("interesting classes", interest.length);
interest
  .sort()
  .slice(0, 150)
  .forEach((c) => console.log("CLS", c.slice(0, 220)));

const ids = [...html.matchAll(/id="([^"]+)"/g)]
  .map((m) => m[1])
  .filter((i) =>
    /head|brain|eye|hero|app|canvas|portrait|mind|three|tour|object/i.test(i),
  );
console.log("ids", ids);

const dataAttrs = [
  ...new Set(
    [...html.matchAll(/\s(data-[a-zA-Z0-9_-]+)(=("[^"]*"|'[^']*'))?/g)].map(
      (m) => m[1] + (m[2] || ""),
    ),
  ),
];
console.log(
  "data attrs sample",
  dataAttrs
    .filter((d) =>
      /head|brain|eye|hero|w-|ix|gsap|rive|three|scroll|mouse|parallax|wf|barba|lenis/i.test(
        d,
      ),
    )
    .slice(0, 120),
);

const urls = [
  ...html.matchAll(/https:\/\/cdn\.prod\.website-files\.com\/[^"'\s)>]+/g),
].map((m) => m[0]);
const uniq = [...new Set(urls)];
console.log("cdn urls", uniq.length);
const assetNames = uniq.map((u) => decodeURIComponent(u.split("/").pop()));
assetNames
  .filter((n) =>
    /head|brain|eye|tour|mind|object|prop|skull|face|cut|half|mask|show|media|book|heart|cloud|quote/i.test(
      n,
    ),
  )
  .forEach((n) => console.log("ASSET", n));

// Extract a rough DOM snippet around "hero" / "tour" / "open-head"
for (const key of ["tour_head", "open-head", "hero", "eyeball", "pupil", "brain-objects"]) {
  const idx = html.toLowerCase().indexOf(key);
  if (idx >= 0) {
    console.log("\n==== context", key, "====");
    console.log(html.slice(Math.max(0, idx - 400), idx + 800).replace(/\s+/g, " ").slice(0, 1200));
  }
}
