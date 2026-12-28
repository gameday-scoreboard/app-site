// Checks the setup page on every pull request and on main: an iPhone, an
// Android phone and a computer at 375 px and 1280 px wide each get their own store button, every
// link on the site answers 200, and links into /setup/ from the install site
// still land on something. The fix page gets the same devices and widths, with
// and without a panel's name.
//
//   npm ci --prefix tests && npx --prefix tests playwright install chromium
//   node tests/check.mjs [--shots <folder>]
//
// It serves the repo itself, so it checks this commit, not the live site.
// A link to app.gameday-scoreboard.com is checked against these files too.

import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { join, extname, normalize, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://app.gameday-scoreboard.com";
const shots = process.argv.includes("--shots") ? process.argv[process.argv.indexOf("--shots") + 1] : null;

const UA = {
  ios: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
  android: "Mozilla/5.0 (Linux; Android 15; Pixel 7a) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36",
  computer: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36",
};
const WIDTHS = [375, 1280];
// Pages on the install site that link here; their #fragments must resolve.
const INBOUND = [
  "https://install.gameday-scoreboard.com/",
  "https://install.gameday-scoreboard.com/support/",
  "https://install.gameday-scoreboard.com/diy/",
];
const INBOUND_DEV = ["index.html", "support/index.html", "diy/index.html"]
  .map((f) => `https://raw.githubusercontent.com/gameday-scoreboard/gameday-scoreboard/dev/docs/site/${f}`);
// Fragments the page sends elsewhere on purpose (see the script in its head).
const MOVED = { remote: "https://docs.gameday-scoreboard.com/using/remote/" };

const failures = [];
const fail = (msg) => { failures.push(msg); console.log(`FAIL ${msg}`); };
const ok = (msg) => console.log(`ok   ${msg}`);

// A static server over the repo, like GitHub Pages: /dir/ serves dir/index.html.
const TYPES = { ".html": "text/html", ".png": "image/png", ".jpg": "image/jpeg", ".json": "application/json", ".svg": "image/svg+xml", ".pdf": "application/pdf" };
const server = createServer(async (req, res) => {
  // The trailing slash is checked first: on Windows normalize turns it into "\\".
  let path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (path.endsWith("/")) path += "index.html";
  path = normalize(path);
  try {
    const body = await readFile(join(ROOT, path));
    res.writeHead(200, { "content-type": TYPES[extname(path)] || "application/octet-stream" });
    res.end(body);
  } catch {
    // GitHub Pages answers a missing page with 404.html.
    res.writeHead(404, { "content-type": "text/html" });
    res.end(await readFile(join(ROOT, "404.html")));
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const LOCAL = `http://127.0.0.1:${server.address().port}`;
const local = (u) => (u.startsWith(SITE) ? LOCAL + u.slice(SITE.length) : u);

const browser = await chromium.launch();
const links = new Set();
let ids = null;

async function page(device, width) {
  const ctx = await browser.newContext({
    userAgent: UA[device], viewport: { width, height: 900 },
    isMobile: device !== "computer" && width < 800, hasTouch: device !== "computer",
  });
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  p.on("response", (r) => r.url().startsWith(LOCAL) && r.status() !== 200 && errors.push(`${r.status()} ${r.url()}`));
  return { ctx, p, errors };
}

// 0. Every panel picture the setup page plays is there, at the panel's own
// 128 x 64. The panel stops at a missing one, and the page says nothing.
const played = new Set([...(await readFile(join(ROOT, "setup/index.html"), "utf8")).matchAll(/data-play="([^"]*)"/g)]
  .flatMap((m) => m[1].split(",").map((f) => f.trim().split(/\s+/)[0])));
if (!played.size) fail("panel pictures: the setup page plays none");
for (const name of played) {
  const png = await readFile(join(ROOT, "media/setup", `${name}.png`)).catch(() => null);
  const size = png && (png.length > 24 && png.toString("latin1", 1, 4) === "PNG"
    ? `${png.readUInt32BE(16)} x ${png.readUInt32BE(20)}` : "not a PNG");
  if (size === "128 x 64") ok(`panel picture ${name}`);
  else fail(`panel picture ${name}: ${png ? `is ${size}, not 128 x 64` : "missing from media/setup/"}`);
}

// 1. Each device at each width.
for (const device of Object.keys(UA)) {
  for (const width of WIDTHS) {
    const name = `${device} ${width}px`;
    const { ctx, p, errors } = await page(device, width);
    await p.goto(`${LOCAL}/setup/`, { waitUntil: "load" });
    await p.waitForTimeout(600);
    const s = await p.evaluate(() => {
      const shown = (sel) => { const e = document.querySelector(sel); return !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden"; };
      // The hero panel draws LEDs: count pixels brighter than the background.
      const c = document.querySelector(".hero canvas.led"), g = c.getContext("2d");
      const d = g.getImageData(0, 0, c.width, c.height).data;
      let lit = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 200) lit++;
      return {
        device: document.documentElement.dataset.device,
        ios: shown("#store-ios"), android: shown("#store-android"),
        altIos: shown(".alt.ios"), altAndroid: shown(".alt.android"), qr: shown(".qr"), guide: shown("#guide"),
        overflow: document.documentElement.scrollWidth - innerWidth,
        lit, noApp: !!document.getElementById("no-app"),
        mockup: !!document.querySelector("[data-mockup], .mock"),
        hrefs: [...document.querySelectorAll("a[href]")].map((a) => a.href),
        meta: [...document.querySelectorAll('link[rel=canonical], meta[property^="og:"], meta[name^="twitter:"]')]
          .map((m) => m.href || m.content).filter((v) => /^https?:/.test(v)),
        missing: ["title", "meta[name=description]", "link[rel=canonical]", 'meta[property="og:title"]', 'meta[property="og:description"]',
          'meta[property="og:url"]', 'meta[property="og:image"]', 'meta[name="twitter:card"]']
          .filter((sel) => { const e = document.querySelector(sel); return !e || !(e.textContent || e.href || e.content); }),
        ids: [...document.querySelectorAll("[id]")].map((e) => e.id),
      };
    });
    ids ??= new Set(s.ids);
    const want = {
      ios: { ios: true, android: false, altIos: true, altAndroid: false, qr: false },
      android: { ios: false, android: true, altIos: false, altAndroid: true, qr: false },
      computer: { ios: true, android: true, altIos: false, altAndroid: false, qr: true },
    }[device];
    const wrong = Object.keys(want).filter((k) => s[k] !== want[k]);
    if (s.device !== device) fail(`${name}: detected as ${s.device}`);
    else if (wrong.length) fail(`${name}: wrong ${wrong.map((k) => `${k}=${s[k]}`).join(", ")}`);
    else ok(`${name}: ${device === "computer" ? "both store buttons and the QR" : `one ${device} button and the other phone's line`}`);
    if (s.overflow > 0) fail(`${name}: page scrolls sideways by ${s.overflow}px`);
    if (s.lit < 200) fail(`${name}: hero panel drew only ${s.lit} lit pixels`);
    if (!s.noApp) fail(`${name}: no #no-app anchor`);
    if (s.mockup) fail(`${name}: the mockup's device switch is still on the page`);
    if (s.missing.length) fail(`${name}: missing ${s.missing.join(", ")}`);
    // Both apps are public, so nothing on the page calls one a beta or a test.
    const beta = await p.evaluate(() => /\b(beta|testflight|closed test|testers?)\b/i.exec(document.body.innerText)?.[0]);
    if (beta) fail(`${name}: the page says "${beta}"`);
    // Android's button opens the app, or falls back to the store.
    if (device === "android") {
      const a = await p.getAttribute("#store-android", "href");
      const m = /^intent:\/\/app\.gameday-scoreboard\.com\/setup#Intent;scheme=https;package=([\w.]+);S\.browser_fallback_url=([^;]+);end$/.exec(a);
      const assetlinks = JSON.parse(await readFile(join(ROOT, ".well-known/assetlinks.json"), "utf8"));
      if (!m) fail(`${name}: Android button isn't an app link with a store fallback: ${a}`);
      else if (!assetlinks.some((e) => e.target.package_name === m[1])) fail(`${name}: Android button opens ${m[1]}, not the app in assetlinks.json`);
      else { links.add(decodeURIComponent(m[2])); ok(`${name}: Android button opens ${m[1]}, else the store`); }
    }
    // Each panel on the page starts drawing once it's scrolled to.
    const blank = [];
    for (const c of await p.$$("canvas.led")) {
      await c.scrollIntoViewIfNeeded();
      await p.waitForTimeout(250);
      const n = await c.evaluate((c) => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; }); // undrawn = transparent
      if (n < 50) blank.push(await c.evaluate((c) => c.closest(".step, .tile, .bezel")?.textContent.trim().slice(0, 30) || "?"));
    }
    if (blank.length) fail(`${name}: panels that never drew: ${blank.join(" | ")}`);
    await p.evaluate(() => scrollTo(0, 0));
    // The page is the three steps and nothing to read under them.
    const extra = await p.$$eval(".tile, .answer, details, .button-line", (es) => es.length);
    if (extra) fail(`${name}: ${extra} troubleshooting blocks are back on the page; they live on the docs help page`);
    const steps = await p.$$eval(".step", (es) => es.length);
    if (steps !== 3) fail(`${name}: ${steps} steps, expected 3`);
    // Step 2 holds the same store buttons as the top of the page.
    const same = await p.evaluate(() => {
      const seen = (a) => a.getClientRects().length > 0;
      const top = [...document.querySelectorAll(".hero .store")].filter(seen).map((a) => a.href);
      const step = [...document.querySelectorAll("#step-stores .store")].filter(seen).map((a) => a.href);
      return top.length > 0 && top.join() === step.join();
    });
    if (!same) fail(`${name}: step 2's store buttons don't match the ones at the top`);
    // The printable guide opens from the docs site (step 5 checks it answers).
    if (!s.guide || !s.hrefs.includes("https://docs.gameday-scoreboard.com/setup-guide.pdf")) fail(`${name}: no setup guide link`);
    if (!(await p.$("#help a[href*='docs.gameday-scoreboard.com/help/']"))) fail(`${name}: no help link under the steps`);
    s.hrefs.concat(s.meta).forEach((h) => !h.startsWith("intent:") && links.add(h.replace(LOCAL, SITE)));
    if (shots) { await mkdir(shots, { recursive: true }); await p.screenshot({ path: join(shots, `${device}-${width}.png`), fullPage: true }); }
    if (errors.length) fail(`${name}: ${errors.join("; ")}`);
    await ctx.close();
  }
}

// 2. The other pages on this site (the root one redirects, so read the files).
for (const file of ["index.html", "404.html"]) {
  const html = await readFile(join(ROOT, file), "utf8");
  for (const [, h] of html.matchAll(/(?:href|url)=["']?([^"'>\s]+)/g)) links.add(new URL(h, `${SITE}/`).href);
}

// 3. Old links to #remote land on the remote's docs page.
{
  const { ctx, p } = await page("ios", 375);
  await p.route(MOVED.remote, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "moved" }));
  await p.goto(`${LOCAL}/setup/#remote`);
  await p.waitForURL(MOVED.remote, { timeout: 5000 }).catch(() => {});
  if (p.url() === MOVED.remote) ok("/setup/#remote goes to the remote's docs page"); else fail(`/setup/#remote stayed at ${p.url()}`);
  await ctx.close();
}

// 3a. A panel's Lost Wi-Fi QR code without the app installed lands on that
// panel's fix page; any other missing page stays on "Page not found".
{
  const { ctx, p } = await page("ios", 375);
  const want = `${LOCAL}/fix/?panel=2f6a70`;
  // The redirect in <head> can cut this navigation off, which goto reports
  // as an error; the URL check below is what counts.
  await p.goto(`${LOCAL}/w2f6a70`).catch(() => {});
  await p.waitForURL(want, { timeout: 5000 }).catch(() => {});
  if (p.url() === want) ok("/w2f6a70 goes to that panel's fix page"); else fail(`/w2f6a70 stayed at ${p.url()}`);
  for (const other of ["/w2f6a7", "/w2F6A70", "/wxyz123", "/nothing"]) {
    // The redirect runs in <head>, so a page that loads to the end with its
    // own heading never redirected.
    await p.goto(`${LOCAL}${other}`, { waitUntil: "load" });
    const heading = await p.locator("h1").first().textContent().catch(() => "");
    if (p.url() === `${LOCAL}${other}` && /Page not found/.test(heading)) ok(`${other} stays on Page not found`);
    else fail(`${other} went to ${p.url()} (${heading})`);
  }
  await ctx.close();
}

// 3b. The fix page on each device and width: with a panel, without one, and
// with a name that isn't a panel's.
{
  const setup = await readFile(join(ROOT, "setup/index.html"), "utf8");
  const fix = await readFile(join(ROOT, "fix/index.html"), "utf8");
  const href = (html, id) => new RegExp(`id="${id}" href="([^"]+)"`).exec(html)?.[1];
  for (const id of ["store-ios", "store-android"])
    if (!href(fix, id) || href(fix, id) !== href(setup, id)) fail(`fix page: #${id} is ${href(fix, id)}, the setup page has ${href(setup, id)}`);
  const NO_NAME = "Game Day and six letters and numbers";
  const CASES = [
    { q: "?panel=2f6a70", kicker: "Game Day 2f6a70", wifi: "Game Day 2f6a70", app: "w2f6a70", shot: "panel" },
    { q: "", kicker: "Game Day Scoreboard", wifi: NO_NAME, app: "setup", shot: "no-panel" },
    { q: "?panel=%3Cb%3Ehi", kicker: "Game Day Scoreboard", wifi: NO_NAME, app: "setup" },
  ];
  for (const device of Object.keys(UA)) for (const width of WIDTHS) for (const c of CASES) {
    const name = `fix ${device} ${width}px ${c.q || "(no panel)"}`, before = failures.length;
    const { ctx, p, errors } = await page(device, width);
    const outside = [];
    p.on("request", (r) => { if (!r.url().startsWith(LOCAL)) outside.push(r.url()); });
    await p.goto(`${LOCAL}/fix/${c.q}`, { waitUntil: "load" });
    const s = await p.evaluate(() => ({
      kicker: document.getElementById("panel").textContent, wifi: document.getElementById("wifi-name").textContent,
      steps: [...document.querySelectorAll(".step h2")].map((e) => e.textContent),
      pictures: document.querySelectorAll(".step img").length,
      blank: [...document.images].filter((i) => !i.complete || !i.naturalWidth || i.loading === "lazy").map((i) => i.src),
      stores: [...document.querySelectorAll(".store")].filter((a) => a.getClientRects().length).map((a) => a.id),
      below: document.querySelector(".stores").getBoundingClientRect().top > document.querySelector(".steps").getBoundingClientRect().bottom,
      android: document.getElementById("store-android").getAttribute("href"),
      overflow: document.documentElement.scrollWidth - innerWidth,
      hrefs: [...document.querySelectorAll("a[href]")].map((a) => a.href),
    }));
    if (s.kicker !== c.kicker) fail(`${name}: headed "${s.kicker}"`);
    if (s.wifi !== c.wifi) fail(`${name}: Wi-Fi name "${s.wifi}"`);
    if (s.steps.join(" | ") !== "Press the top button | Connect your phone to the panel | Pick your Wi-Fi") fail(`${name}: steps ${s.steps.join(" | ")}`);
    if (s.pictures !== 3) fail(`${name}: ${s.pictures} step pictures, expected 3`);
    if (s.blank.length) fail(`${name}: pictures not loaded up front: ${s.blank.join(", ")}`);
    const stores = { ios: "store-ios", android: "store-android", computer: "store-ios,store-android" }[device];
    if (s.stores.join() !== stores) fail(`${name}: shows ${s.stores.join() || "no store button"}`);
    if (!s.below) fail(`${name}: the store buttons aren't under the steps`);
    const intent = `intent://app.gameday-scoreboard.com/${c.app}#Intent;scheme=https;package=app.gamedayscoreboard.scoreboard;S.browser_fallback_url=${encodeURIComponent(href(setup, "store-android"))};end`;
    if (device === "android" && s.android !== intent) fail(`${name}: Android button is ${s.android}`);
    if (s.overflow > 0) fail(`${name}: page scrolls sideways by ${s.overflow}px`);
    if (outside.length) fail(`${name}: loads ${outside.join(", ")} from elsewhere`);
    if (errors.length) fail(`${name}: ${errors.join("; ")}`);
    // The panel's own address only answers on the panel's Wi-Fi.
    s.hrefs.forEach((h) => !h.startsWith("intent:") && !h.startsWith("http://192.168.4.1/") && links.add(h.replace(LOCAL, SITE)));
    if (shots && c.shot) { await mkdir(shots, { recursive: true }); await p.screenshot({ path: join(shots, `fix-${c.shot}-${device}-${width}.png`), fullPage: true }); }
    if (failures.length === before) ok(`${name}: three steps, ${c.wifi === NO_NAME ? "no panel named" : c.wifi}, store buttons under them`);
    await ctx.close();
  }
}

// 3c. ?get=app (the printed setup sheet's code) sends a phone straight to its
// store and leaves a computer on the page. Plain /setup/ stays put (step 1).
{
  const html = await readFile(join(ROOT, "setup/index.html"), "utf8");
  const href = (id) => new RegExp(`id="${id}" href="([^"]+)"`).exec(html)[1];
  const want = { ios: href("store-ios"), android: href("store-android"), computer: null };
  for (const device of Object.keys(want)) {
    const { ctx, p } = await page(device, 375);
    await p.route(/^https:\/\/(apps\.apple\.com|play\.google\.com)\//, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "store" }));
    await p.goto(`${LOCAL}/setup/?get=app`);
    if (want[device]) {
      await p.waitForURL(want[device], { timeout: 5000 }).catch(() => {});
      if (p.url() === want[device]) ok(`${device}: /setup/?get=app goes to ${want[device]}`);
      else fail(`${device}: /setup/?get=app stayed at ${p.url()}`);
    } else {
      await p.waitForTimeout(600);
      if (p.url() === `${LOCAL}/setup/?get=app`) ok("computer: /setup/?get=app stays on the page");
      else fail(`computer: /setup/?get=app went to ${p.url()}`);
    }
    await ctx.close();
  }
}

// 4. Links into /setup/ from the install site, live and on the firmware repo's dev.
// A site that says it's busy (429) is asked again after 5 and 15 seconds.
async function get(u) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(u, { redirect: "follow", headers: { "user-agent": UA.computer }, signal: AbortSignal.timeout(20000) });
      if (r.status !== 429 || i === 2) return r;
      await new Promise((done) => setTimeout(done, [5000, 15000][i]));
    } catch (e) { if (i === 2) return { status: `error ${e.cause?.code || e.message}` }; }
  }
}
for (const u of [...INBOUND, ...INBOUND_DEV]) {
  const r = await get(u);
  if (r.status !== 200) { fail(`inbound: ${u} answered ${r.status}`); continue; }
  const html = await r.text();
  const into = [...html.matchAll(/href="(https:\/\/app\.gameday-scoreboard\.com\/setup\/?(#[^"]*)?)"/g)];
  for (const [, href, frag] of into) {
    const id = frag?.slice(1);
    if (!id) continue;
    if (MOVED[id]) { links.add(MOVED[id]); ok(`inbound: ${href} from ${u} is redirected`); }
    else if (ids.has(id)) ok(`inbound: ${href} from ${u}`);
    else fail(`inbound: ${u} links ${href}, and the page has no #${id}`);
  }
  if (/under "Without the app"/.test(html)) console.log(`note ${u} still points to "Without the app", which the page now calls "No app?"`);
}

// 5. Every link answers 200.
for (const u of [...links].sort()) {
  if (!/^https?:/.test(u)) continue;
  const [base, frag] = u.split("#");
  const r = await get(local(base));
  // Someone else's site still busy after that says nothing about the link.
  if (r.status === 429 && !/(^|\.)gameday-scoreboard\.com$/.test(new URL(base).hostname)) { console.log(`note 429 ${u}: not checked, that site was busy`); continue; }
  if (r.status !== 200) { fail(`${r.status} ${u}`); continue; }
  // A #fragment on one of our own sites has to name something on that page.
  if (frag && /gameday-scoreboard\.com/.test(base) && !(await r.text()).includes(`id="${frag}"`)) fail(`200 but no #${frag} on ${base}`);
  else ok(`200 ${u}`);
}

await browser.close();
server.close();
console.log(failures.length ? `\n${failures.length} failed` : "\nall passed");
process.exit(failures.length ? 1 : 0);
