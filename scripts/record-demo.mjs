// Records the demo video (docs/presentation/video): the China news story through T1-T6, with a
// visible cursor that moves on eased curves and pauses to read, and captions on screen.
// Dev-only, like the other scripts: the app itself has no build step.
//
//   npm run record:demo                    -> docs/presentation/video/green-paradox-demo.mp4 (+ .srt)
//   npm run record:demo -- --clean         -> green-paradox-demo-clean.mp4, no captions on screen
//   node scripts/record-demo.mjs out.mp4   -> another file
// The .srt holds the captions with their times, to import as a subtitle track in a video editor
// (DaVinci Resolve, Premiere, Kdenlive, Shotcut); it matches the video of the same run.
//
// Needs Playwright's Chromium (npx playwright install chromium) and ffmpeg on the PATH. Frames come
// from the Chrome screencast (sharper than Playwright's own video) and ffmpeg joins them at 30 fps.
// The repository is served through Playwright routing, so no local server is needed; D3 still
// loads from the CDN. Caption numbers were checked against the app and the CSV (28/11).
import { chromium } from "playwright";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ORIGIN = "http://green-paradox.local";
const FRAMES = (await mkdtemp(path.join(tmpdir(), "green-paradox-frames-"))) + "/";
const args = process.argv.slice(2);
// --clean: no captions drawn on the video; they go only to the .srt, for a video editor.
const CLEAN = args.includes("--clean");
const OUT = path.resolve(args.find((a) => !a.startsWith("--"))
  ?? path.join(ROOT, `docs/presentation/video/green-paradox-demo${CLEAN ? "-clean" : ""}.mp4`));
const W = 1920, H = 1080;

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".csv": "text/csv", ".svg": "image/svg+xml", ".png": "image/png" };

async function serveRepo(context) {
  await context.route(`${ORIGIN}/**`, async (route) => {
    let file = path.join(ROOT, decodeURIComponent(new URL(route.request().url()).pathname));
    if (file.endsWith("/")) file += "index.html";
    try {
      await route.fulfill({ status: 200, body: await readFile(file), contentType: TYPES[path.extname(file)] ?? "application/octet-stream" });
    } catch {
      await route.fulfill({ status: 404, body: "not found" });
    }
  });
}

// ---------- overlay: cursor and captions (injected into every page) ----------
const overlay = () => {
  const install = () => {
    if (document.getElementById("__cursor")) return;
    const style = document.createElement("style");
    style.textContent = `
      #__cursor { position: fixed; left: 0; top: 0; width: 22px; height: 30px; z-index: 2147483647;
        pointer-events: none; transform: translate(-100px,-100px); }
      #__ripple { position: fixed; z-index: 2147483646; pointer-events: none; width: 34px; height: 34px;
        margin: -17px 0 0 -17px; border-radius: 50%; border: 3px solid rgba(37,99,235,.75); opacity: 0; }
      #__ripple.on { animation: __rip .45s ease-out; }
      @keyframes __rip { from { transform: scale(.3); opacity: 1 } to { transform: scale(1.3); opacity: 0 } }
      #__caption { position: fixed; left: 50%; bottom: 46px; transform: translate(-50%, 12px); z-index: 2147483645;
        max-width: 1250px; padding: 14px 26px; border-radius: 12px; background: rgba(17,24,39,.88); color: #fff;
        font: 500 27px/1.35 system-ui, sans-serif; text-align: center; opacity: 0; pointer-events: none;
        transition: opacity .45s ease, transform .45s ease; box-shadow: 0 8px 30px rgba(0,0,0,.25); }
      #__caption.on { opacity: 1; transform: translate(-50%, 0); }
      #__caption .tag { display: inline-block; margin-right: 12px; padding: 2px 10px; border-radius: 6px;
        background: #2563eb; font-size: 21px; font-weight: 700; vertical-align: 3px; }
      #__caption small { display: block; margin-top: 4px; font-size: 20px; color: #cbd5e1; font-weight: 400; }
      #__card { position: fixed; inset: 0; z-index: 2147483640; display: flex; flex-direction: column;
        justify-content: center; align-items: center; gap: 26px; background: #0f172a; color: #fff;
        font-family: system-ui, sans-serif; opacity: 0; transition: opacity .7s ease; pointer-events: none; }
      #__card.on { opacity: 1; }
      #__card .news { width: 1180px; padding: 26px 34px; background: #1e293b; border-radius: 14px;
        opacity: 0; transform: translateY(14px); transition: all .6s ease; }
      #__card .news.on { opacity: 1; transform: none; }
      #__card .src { font-size: 19px; color: #94a3b8; letter-spacing: .05em; text-transform: uppercase; }
      #__card .head { margin-top: 8px; font-size: 34px; font-weight: 650; line-height: 1.25; }
      #__card .ex { margin-top: 12px; font-size: 23px; line-height: 1.45; color: #cbd5e1; }
      #__card .q { margin-top: 14px; font-size: 50px; font-weight: 750; text-align: center; opacity: 0; transition: opacity .8s ease; }
      #__card .q.on { opacity: 1; }
      #__card .q small { display: block; margin-top: 14px; font-size: 26px; font-weight: 400; color: #cbd5e1; }
      #__card .credits { font-size: 19px; color: #94a3b8; opacity: 0; transition: opacity .8s ease; }
      #__card .credits.on { opacity: 1; }
      #__dropdown { position: fixed; z-index: 2147483600; background: #fff; border: 1px solid #9ca3af; border-radius: 6px;
        box-shadow: 0 8px 24px rgba(0,0,0,.18); padding: 4px 0; font: 15px system-ui, sans-serif; color: #111; }
      #__dropdown div { padding: 7px 12px; }
      #__dropdown div.sel { background: #e5e7eb; }
      #__dropdown div.hot { background: #2563eb; color: #fff; }
      #__card .q em { color: #4ade80; font-style: normal; }
    `;
    document.documentElement.appendChild(style);
    const cursor = document.createElement("div");
    cursor.id = "__cursor";
    cursor.innerHTML = `<svg width="22" height="30" viewBox="0 0 22 30"><path d="M1 1 L1 24 L7 18.5 L11 28 L15 26.3 L11 17 L19 17 Z"
      fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
    const ripple = document.createElement("div");
    ripple.id = "__ripple";
    const caption = document.createElement("div");
    caption.id = "__caption";
    document.documentElement.append(cursor, ripple, caption);
    const last = JSON.parse(sessionStorage.getItem("__xy") ?? "[960,540]");
    cursor.style.transform = `translate(${last[0]}px,${last[1]}px)`;
    addEventListener("mousemove", (e) => {
      cursor.style.transform = `translate(${e.clientX}px,${e.clientY}px)`;
      sessionStorage.setItem("__xy", JSON.stringify([e.clientX, e.clientY]));
    }, true);
    addEventListener("mousedown", (e) => {
      ripple.style.left = e.clientX + "px"; ripple.style.top = e.clientY + "px";
      ripple.classList.remove("on"); void ripple.offsetWidth; ripple.classList.add("on");
    }, true);
    window.__caption = (html) => {
      if (!html) { caption.classList.remove("on"); return; }
      caption.innerHTML = html; caption.classList.add("on");
    };
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install);
  else install();
};

// ---------- recording ----------
const browser = await chromium.launch({ args: ["--hide-scrollbars", "--force-device-scale-factor=1"] });
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
await serveRepo(context);
await context.addInitScript(overlay);
await context.addInitScript(() => { try { localStorage.removeItem("green-paradox.hide-compare-help"); } catch {} });
const page = await context.newPage();
page.on("pageerror", (e) => console.log("pageerror:", e.message));

const frames = [];
let skipped = 0, pausedAt = null; // seconds cut out while a page loads
const SCREENCAST = { format: "jpeg", quality: 92, maxWidth: W, maxHeight: H, everyNthFrame: 1 };
const pause = async () => { await cdp.send("Page.stopScreencast"); pausedAt = Date.now() / 1000; };
const resume = async () => { skipped += Date.now() / 1000 - pausedAt; pausedAt = null; await cdp.send("Page.startScreencast", SCREENCAST); };
const cdp = await context.newCDPSession(page);
cdp.on("Page.screencastFrame", async ({ data, metadata, sessionId }) => {
  const file = `${FRAMES}${String(frames.length).padStart(6, "0")}.jpg`;
  if (pausedAt !== null) { cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {}); return; }
  frames.push({ file, t: metadata.timestamp - skipped });
  await writeFile(file, Buffer.from(data, "base64"));
  cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
});

// ---------- human-like helpers ----------
let mouse = { x: 960, y: 540 };
const wait = (ms) => page.waitForTimeout(ms);
const rand = (a, b) => a + Math.random() * (b - a);
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// Curved, eased path; duration grows with distance, like a hand.
async function moveTo(x, y, { speed = 1 } = {}) {
  const from = { ...mouse };
  const dist = Math.hypot(x - from.x, y - from.y);
  if (dist < 1) return;
  const ms = (220 + Math.min(750, dist * 0.6)) / speed;
  const n = Math.max(12, Math.round(ms / 16));
  const bend = Math.min(120, dist * 0.18) * (Math.random() < 0.5 ? -1 : 1);
  const nx = -(y - from.y) / dist, ny = (x - from.x) / dist;
  const cx = (from.x + x) / 2 + nx * bend, cy = (from.y + y) / 2 + ny * bend;
  for (let i = 1; i <= n; i++) {
    const t = ease(i / n);
    const px = (1 - t) ** 2 * from.x + 2 * (1 - t) * t * cx + t * t * x;
    const py = (1 - t) ** 2 * from.y + 2 * (1 - t) * t * cy + t * t * y;
    await page.mouse.move(px, py);
    await wait(16);
  }
  mouse = { x, y };
}

async function click(x, y) {
  await moveTo(x, y);
  await wait(rand(150, 280));
  await page.mouse.down();
  await wait(rand(70, 120));
  await page.mouse.up();
  await wait(rand(250, 400));
}

// Slow sweep across a chart, as if reading it.
async function sweep(points, msEach = 700) {
  for (const [x, y] of points) { await moveTo(x, y, { speed: 0.7 }); await wait(msEach); }
}

async function box(selector, pick) {
  return page.evaluate(([sel, pick]) => {
    const els = [...document.querySelectorAll(sel)].filter((e) => {
      const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0;
    });
    const el = pick == null ? els[0] : els.find((e) => {
      const d = window.d3?.select(e).datum();
      return d === pick || d?.key === pick || d?.r?.key === pick || d?.[0] === pick || e.textContent.trim() === pick;
    });
    if (!el) return null;
    const r = el.getBoundingClientRect();
    let cx = r.x + r.width / 2, cy = r.y + r.height / 2;
    // Shapes (countries, continents): the hit point must be on the shape itself, near its middle.
    if (el instanceof SVGGeometryElement && !el.closest(".entity-menu")) {
      const hits = (x, y) => { const t = document.elementFromPoint(x, y); return t === el || el.contains(t) || t?.closest?.("g") === el.closest("g") && t === el; };
      if (!hits(cx, cy)) {
        let best = null;
        for (let i = 1; i < 24; i++) for (let j = 1; j < 24; j++) {
          const x = r.x + r.width * i / 24, y = r.y + r.height * j / 24;
          if (hits(x, y)) { const d = (x - cx) ** 2 + (y - cy) ** 2; if (!best || d < best.d) best = { x, y, d }; }
        }
        if (best) { cx = best.x; cy = best.y; }
      }
    }
    return { x: r.x, y: r.y, w: r.width, h: r.height, cx, cy };
  }, [selector, pick]);
}

async function clickOn(selector, pick, dx = 0, dy = 0) {
  const b = await box(selector, pick);
    if (!b) throw new Error(`not found: ${selector} ${pick ?? ""}`);
  await click(b.cx + dx, b.cy + dy);
  return b;
}
async function hoverOn(selector, pick, ms = 900, dx = 0, dy = 0) {
  const b = await box(selector, pick);
  if (!b) throw new Error(`not found: ${selector} ${pick ?? ""}`);
  await moveTo(b.cx + dx, b.cy + dy);
  await wait(ms);
  return b;
}

// Every caption, with its time on the video's clock, for the .srt.
const captionLog = [];
const caption = async (html) => {
  captionLog.push({ t: Date.now() / 1000 - skipped, html });
  if (!CLEAN) await page.evaluate((h) => window.__caption?.(h), html);
};
const say = async (html, ms = 0) => { await caption(html); if (ms) await wait(ms); };
const tag = (t) => `<span class="tag">${t}</span>`;

async function wheel(dy) {
  const steps = 8;
  for (let i = 0; i < steps; i++) { await page.mouse.wheel(0, dy / steps); await wait(35); }
  await wait(400);
}

// Headless Chrome draws no native <select> popup, so a look-alike list is shown and clicked.
async function pickOption(selector, value) {
  const b = await box(selector);
  await click(b.cx, b.cy);
  const target = await page.evaluate(([sel, value]) => {
    const s = document.querySelector(sel); const r = s.getBoundingClientRect();
    const list = document.createElement("div"); list.id = "__dropdown";
    list.style.left = r.x + "px"; list.style.top = r.bottom + 3 + "px"; list.style.minWidth = r.width + "px";
    const addOption = (o, indent) => {
      const d = document.createElement("div"); d.textContent = o.text; d.dataset.value = o.value;
      if (indent) d.style.paddingLeft = "22px";
      if (o.value === s.value) d.className = "sel";
      d.addEventListener("mouseenter", () => { list.querySelectorAll("div[data-value]").forEach((x) => x.classList.remove("hot")); d.classList.add("hot"); });
      list.appendChild(d);
    };
    for (const c of s.children) {
      if (c.tagName === "OPTGROUP") {
        const h = document.createElement("div"); h.textContent = c.label;
        h.style.cssText = "font-weight:700;color:#374151;padding:6px 12px 3px";
        list.appendChild(h);
        for (const o of c.children) addOption(o, true);
      } else addOption(c, false);
    }
    document.documentElement.appendChild(list);
    const t = list.querySelector(`[data-value="${value}"]`).getBoundingClientRect();
    return { x: t.x + 40, y: t.y + t.height / 2 };
  }, [selector, value]);
  await wait(450);
  await click(target.x, target.y);
  await page.evaluate(() => document.getElementById("__dropdown")?.remove());
  await page.selectOption(selector, value);
  await wait(600);
}

// Drags the end-year handle of the slider to a year, like a hand would.
async function dragYear(year) {
  const h = await page.$$eval("#global-filters input[type=range]", (els) => {
    const e = els[els.length - 1]; const r = e.getBoundingClientRect();
    const min = +e.min, max = +e.max, v = +e.value, thumb = 16;
    const at = (y) => r.x + thumb / 2 + (r.width - thumb) * (y - min) / (max - min);
    return { from: at(v), y: r.y + r.height / 2, to: null, step: (r.width - thumb) / (max - min), v };
  });
  const to = h.from + (year - h.v) * h.step;
  await moveTo(h.from, h.y);
  await wait(250);
  await page.mouse.down();
  const n = 26;
  for (let i = 1; i <= n; i++) { await page.mouse.move(h.from + (to - h.from) * ease(i / n), h.y); await wait(28); }
  await page.mouse.up();
  mouse = { x: to, y: h.y };
  await wait(500);
}

// ================================= SCRIPT =================================
const card = (html) => page.evaluate((html) => {
  document.getElementById("__card")?.remove();
  const c = document.createElement("div"); c.id = "__card"; c.className = "on"; c.innerHTML = html;
  document.documentElement.appendChild(c);
}, html);
const reveal = (sel, i = 0) => page.evaluate(([sel, i]) => document.querySelectorAll(`#__card ${sel}`)[i]?.classList.add("on"), [sel, i]);

await page.goto(`${ORIGIN}/src/index.html`);
await card(`
  <div class="news"><div class="src">Reuters, 13 February 2025</div>
    <div class="head">China's 2024 coal power construction hits 10-year high, researchers say</div>
    <div class="ex">"China started construction on 94.5 gigawatts of coal-fired power in 2024, the highest volume of new
      builds since 2015, hampering the country's transition away from fossil fuels."</div></div>
  <div class="news"><div class="src">Euronews and AP, 3 February 2026</div>
    <div class="head">Wind and solar are booming in China. So why is it building so many new coal plants?</div>
    <div class="ex">"More than 50 large coal units were commissioned in 2025, up from fewer than 20 a year over the previous decade."</div></div>
  <div class="q">Greener, but not cleaner?</div>`);
await wait(1200);
await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
await wait(700);
await reveal(".news", 0);
await wait(5200);
await reveal(".news", 1);
await wait(4800);
await reveal(".q");
await wait(2200);
await page.evaluate(() => { const c = document.getElementById("__card"); c.style.transition = "opacity .7s ease"; c.classList.remove("on"); });
await wait(1300);
await page.evaluate(() => document.getElementById("__card").remove());

// --- Landing, briefly ---
await say("Green Paradox explores 40 years of electricity data from Our World in Data");
await moveTo(1000, 560);
await wait(900);
await say("");
await clickOn("a.button-primary", "Explore the data →");
await pause();
await page.waitForSelector(".map-continent");
await wait(1500);
await resume();
await wait(600);

// --- T1: overview, who emits the most ---
await say(`${tag("T1")}Starting from the overview, which continent emits the most CO₂e from electricity?`);
let em = await box("#chart-emissions svg");
await sweep([[em.x + em.w * 0.5, em.y + em.h * 0.82], [em.x + em.w * 0.84, em.y + em.h * 0.75]], 700);
await say(`${tag("T1")}Asia emitted about 10,300 Mt in 2024, more than all the other continents together`, 2600);

await say(`${tag("T1")}And who cut its carbon intensity the most since 2000?`);
await pickOption("#map-metric select", "carbonIntensity");
await clickOn("#global-filters button", "Change");
await wait(900);
await hoverOn(".map-continent", "Oceania", 1100);
await say(`${tag("T1")}Oceania cut the most, <b>−210 g/kWh</b>, while Asia cut only <b>−56</b>`);
await hoverOn(".map-continent", "Asia", 2000, 40, 10);
await clickOn("#global-filters button", "Year");
await wait(600);

// --- T2: what Asia is made of ---
await say(`${tag("T2")}What is each continent's electricity made of?`);
const mk = await box("#chart-marimekko svg");
await sweep([[mk.x + mk.w * 0.2, mk.y + mk.h * 0.78]], 900);
await say(`${tag("T2")}Asia makes about half of its electricity from coal (49%), while Europe makes over 60% low-carbon`);
await sweep([[mk.x + mk.w * 0.75, mk.y + mk.h * 0.5]], 1800);

// --- Zoom into Asia ---
await say("Now we zoom into Asia, country by country");
await clickOn(".map-continent", "Asia", 40, 10);
await wait(700);
await clickOn(".entity-menu button", "Explore countries →");
await page.waitForSelector("#chart-bars .hit-area");
await wait(1600);

// --- T3: renewables up, emissions up ---
await say(`${tag("T3")}Which countries gained renewables since 2000, and what happened to their CO₂e?`);
const rows = await page.$$eval("#chart-bars .hit-area", (els) => els.map((e) => {
  const r = e.getBoundingClientRect(); return { key: d3.select(e).datum().key, x: r.x, y: r.y + r.height / 2, w: r.width };
}));
for (const r of rows.slice(0, 3)) { await moveTo(r.x + r.w * 0.55, r.y, { speed: 1.4 }); await wait(280); }
const china = rows.find((r) => r.key === "CHN");
await moveTo(china.x + r0(china.w), china.y);
function r0(w) { return w * 0.45; }
await wait(800);
await say(`${tag("T3")}China gained <b>17 pp</b> of renewables, yet its CO₂e rose <b>427%</b>`, 3000);

// --- The mix chart's filters: coal against low-carbon, and Play to watch them grow ---
await say(`${tag("T3")}Ranking the mix chart by coal, China dwarfs the rest of Asia`);
await pickOption("#chart-marimekko select", "coal");
const mix = async () => page.$$eval("#chart-marimekko .rank-bar", (els) => {
  const e = els.find((x) => d3.select(x).datum()?.record?.key === "CHN"); const r = e.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + Math.min(r.height / 2, 30) };
});
let cb = await mix();
await moveTo(cb.x, cb.y);
await wait(1800);
await say(`${tag("T3")}From 2014, Play shows how it grew`);
await dragYear(2014);
await clickOn("#global-filters button.play");
await moveTo(mouse.x + 70, mouse.y + 18); // rest by the button, off the charts, so no tooltip goes stale
await wait(4500);
await say(`${tag("T3")}China's coal power: <b>4,203</b> to <b>5,828 TWh</b>, +39% in ten years`);
await page.waitForFunction(() => document.querySelector("#global-filters button.play")?.textContent.includes("Play"), null, { timeout: 15000 });
await wait(1600);
await say(`${tag("T3")}Its low-carbon power grew faster, <b>1,422</b> to <b>3,850 TWh</b>, and still trails coal`);
await pickOption("#chart-marimekko select", "lowCarbon");
cb = await mix();
await moveTo(cb.x, cb.y);
await wait(3200);

// --- T4: brush ---
await say(`${tag("T4")}Filtering and brushing finds the dirty grids with high CO₂e per person`);
await clickOn("#chart-scatter button", "≥ 10 Mt");
await wait(1200);
const refs = await page.$$eval("#chart-scatter .reference-line", (els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height })));
const vLine = refs.find((r) => r.w < 3), hLine = refs.find((r) => r.h < 3);
await moveTo(vLine.x - 30, vLine.y + 25);
await wait(400);
await page.mouse.down();
{
  const tx = hLine.x + hLine.w - 10, ty = hLine.y + 10;
  const sx = vLine.x - 30, sy = vLine.y + 25;
  for (let i = 1; i <= 50; i++) {
    const t = ease(i / 50);
    await page.mouse.move(sx + (tx - sx) * t, sy + (ty - sy) * t);
    await wait(22);
  }
  mouse = { x: tx, y: ty };
}
await page.mouse.up();
await wait(900);
const bars = await box("#chart-bars svg");
await sweep([[bars.x + bars.w * 0.45, bars.y + bars.h * 0.4]], 600);
await say(`${tag("T4")}and every chart now shows only that group`, 1800);
await clickOn("#global-filters button", "Clear all");
await wait(500);

// --- Build the comparison: China, India, Japan ---
await say(`${tag("T5")}Then we pick China, India and Japan to compare`);
{
  const rowsNow = await page.$$eval("#chart-bars .hit-area", (els) => els.map((e) => {
    const r = e.getBoundingClientRect(); return { key: d3.select(e).datum().key, x: r.x, y: r.y + r.height / 2, w: r.width };
  }));
  const c = rowsNow.find((r) => r.key === "CHN");
  await click(c.x + c.w * 0.45, c.y);
}
await clickOn(".entity-menu button", "+ Compare");
await wait(900);
const countryPath = "#chart-map g:not(.map-outlines) > path";
await clickOn(countryPath, "IND");
await clickOn(".entity-menu button", "+ Compare");
await wait(700);
await clickOn(countryPath, "JPN");
await clickOn(".entity-menu button", "+ Compare");
await wait(1200);

// --- View C ---
await clickOn(".compare-open");
await page.waitForSelector("#chart-profiles svg");
await wait(1900);
await say(`${tag("T5")}They sit side by side, against Asia as a whole`);
await clickOn("#panel-compare button", "Asia");
await wait(900);
const radars = await page.$$eval("#chart-profiles svg", (els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
await sweep(radars.map(([x, y]) => [x, y - 40]), 600);
await say(`${tag("T5")}China is cleaner than Asia as a whole (38% low-carbon), while India and Japan are dirtier`, 2600);

await wheel(170);
await say(`${tag("T6")}So why did China's CO₂e change? <small>orange shows more electricity, blue a cleaner mix</small>`);
const decomp = await page.$$eval("#chart-compare-rows .compare-rows .compare-row", (rows) => {
  const svgs = rows[0].querySelectorAll("svg");
  const r = svgs[svgs.length - 1].querySelector(".hit-area").getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
});
for (let i = 0; i <= 8; i++) {
  await moveTo(decomp.x + decomp.w * (0.05 + 0.9 * i / 8), decomp.y + decomp.h * 0.45, { speed: 1.4 });
  await wait(i === 8 ? 1000 : 300);
}
await say(`${tag("T6")}Mostly because it made <b>more electricity</b>, as demand grew faster than clean power`, 3000);

// --- 2025: the news ---
await wheel(-170);
await say("And what about 2025, the year of the headlines?");
const handle = await page.$$eval("#global-filters input[type=range]", (els) => {
  const e = els[els.length - 1]; const r = e.getBoundingClientRect();
  const min = +e.min, max = +e.max, v = +e.value;
  const thumb = 16, x = r.x + thumb / 2 + (r.width - thumb) * (v - min) / (max - min);
  return { x, y: r.y + r.height / 2, step: (r.width - thumb) / (max - min) };
});
await moveTo(handle.x, handle.y);
await wait(300);
await page.mouse.down();
for (let i = 1; i <= 12; i++) { await page.mouse.move(handle.x + handle.step * i / 12 * 1.05, handle.y); await wait(30); }
await page.mouse.up();
mouse = { x: handle.x + handle.step, y: handle.y };
await wait(900);
await wheel(170);
const decomp2 = await page.$$eval("#chart-compare-rows .compare-rows .compare-row", (rows) => {
  const svgs = rows[0].querySelectorAll("svg");
  const r = svgs[svgs.length - 1].querySelector(".hit-area").getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
});
await moveTo(decomp2.x + decomp2.w * 0.9, decomp2.y + decomp2.h * 0.45);
await wait(500);
await moveTo(decomp2.x + decomp2.w - 3, decomp2.y + decomp2.h * 0.45, { speed: 0.6 });
await say(`In 2025 China's CO₂e from electricity fell <b>0.8%</b>, its first fall since 2015<small>clean power covered all the new demand, so fossil power fell</small>`, 3800);

// --- Outro ---
await say("");
await card(`
  <div class="q on">Greener, but not yet cleaner.
    <small>For most of 25 years China's demand for electricity grew faster than its clean power,<br>
    until 2025 brought the first fall in emissions since 2015. Is it a turning point, or a pause?</small></div>
  <div class="credits">Data from Our World in Data (Ember, Energy Institute), with news from Reuters (13 Feb 2025) and Euronews and AP (3 Feb 2026)<br>
    Green Paradox, by Paulo Cunha and Tomás Gameiro for Information Visualisation, UA 2026/27</div>`);
await page.evaluate(() => { const c = document.getElementById("__card"); c.classList.remove("on"); void c.offsetWidth; c.classList.add("on"); });
await wait(1600);
await reveal(".credits");
await wait(4200);

await cdp.send("Page.stopScreencast");
await wait(300);
await browser.close();

// ---------- frames -> mp4 ----------
const list = [];
for (let i = 0; i < frames.length; i++) {
  const d = i < frames.length - 1 ? Math.max(0.001, frames[i + 1].t - frames[i].t) : 0.5;
  list.push(`file '${frames[i].file}'`, `duration ${d.toFixed(4)}`);
}
list.push(`file '${frames.at(-1).file}'`);
await writeFile(FRAMES + "frames.txt", list.join("\n"));
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", FRAMES + "frames.txt",
  "-vf", `fps=30,scale=${W}:${H}:flags=lanczos,format=yuv420p`, "-c:v", "libx264", "-preset", "slow", "-crf", "18",
  "-movflags", "+faststart", OUT], { stdio: "inherit" });
const secs = frames.at(-1).t - frames[0].t;
console.log(`frames ${frames.length}, ${secs.toFixed(1)} s -> ${OUT}`);
await rm(FRAMES, { recursive: true, force: true });

// ---------- captions -> .srt ----------
const plain = (html) => html.replace(/<span class="tag">(.*?)<\/span>/g, "[$1] ").replace(/<small>/g, "\n")
  .replace(/<br\s*\/?>/g, "\n").replace(/<[^>]+>/g, "").replace(/[ \t]+/g, " ").trim();
const stamp = (sec) => {
  const ms = Math.max(0, Math.round(sec * 1000));
  const p = (n, w = 2) => String(n).padStart(w, "0");
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};
const t0 = frames[0].t;
const cues = [];
captionLog.forEach((c, i) => {
  const text = plain(c.html);
  if (!text) return;
  const end = (captionLog[i + 1]?.t ?? frames.at(-1).t) - t0;
  cues.push(`${cues.length + 1}\n${stamp(c.t - t0)} --> ${stamp(end)}\n${text}\n`);
});
const SRT = OUT.replace(/\.mp4$/, "") .replace(/-clean$/, "") + ".srt";
await writeFile(SRT, cues.join("\n"));
console.log(`captions ${cues.length} -> ${SRT}`);
