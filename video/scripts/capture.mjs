// Records the live Bastione app (https://bastione.vercel.app) for the film: real clicks and real
// Soroban transactions on Stellar Testnet, from a fresh browser with no wallet. Desktop 1600x900 CSS px,
// device scale 2. Clips run in story order on one browser, because each step needs the last.
//   node scripts/capture.mjs
// Frames go to .cache/frames/<clip>/ (scripts/encode.mjs makes the mp4s), event marks to
// .cache/marks.json and element rects to .cache/meta.json.
import { join, resolve } from "node:path";
import { chromium } from "/Users/mrnetwork/.npm/_npx/51691537fc71f2b0/node_modules/playwright/index.mjs";

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
const BASE = process.env.BASE || "https://bastione.vercel.app";
const ROOT = resolve(new URL("..", import.meta.url).pathname);
const FRAMES = join(ROOT, ".cache/frames");
const STILLS = join(ROOT, "public/stills");
const SCALE = 2;
const DESK = { width: 1600, height: 900 };
const PHONE = { width: 400, height: 860 };
const ALL = ["landing", "wallet", "deploy", "agent", "paid", "signers", "lock", "recover", "fleet", "scanner", "overview"];
const ONLY = process.env.ONLY?.split(",") ?? ALL;
mkdirSync(FRAMES, { recursive: true });
mkdirSync(STILLS, { recursive: true });

const t0 = Date.now();
const log = (...a) => console.log(`+${((Date.now() - t0) / 1000).toFixed(0)}s`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readJson = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : {});
const marks = readJson(join(ROOT, ".cache/marks.json"));
const meta = readJson(join(ROOT, ".cache/meta.json"));
const mark = (k) => { marks[k] = Date.now() / 1000; log("mark", k); };
const save = () => {
  writeFileSync(join(ROOT, ".cache/marks.json"), JSON.stringify(marks, null, 1));
  writeFileSync(join(ROOT, ".cache/meta.json"), JSON.stringify(meta, null, 1));
};

// A visible pointer in Bastione's chartreuse (headless Chrome draws none), a click ring, eased scrolling.
const OVERLAY = `(() => {
  window.__ease = (el, prop, to, ms) => new Promise((done) => {
    const from = el[prop]; const start = performance.now();
    const f = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const step = (now) => { const p = Math.min(1, (now - start) / ms); el[prop] = from + (to - from) * f(p); if (p < 1) requestAnimationFrame(step); else done(el[prop]); };
    requestAnimationFrame(step);
  });
  if (document.getElementById('__cur')) return;
  const s = document.createElement('style');
  s.textContent = 'html{scroll-behavior:auto!important}#__cur{position:fixed;left:-40px;top:-40px;width:20px;height:20px;margin:-10px 0 0 -10px;border-radius:50%;background:rgba(10,11,13,.92);box-shadow:0 0 0 2.5px rgba(212,242,74,.95),0 4px 14px rgba(10,24,19,.35);z-index:2147483647;pointer-events:none;opacity:0;transition:opacity .3s ease,transform .12s ease-out,left .8s cubic-bezier(.22,1,.36,1),top .8s cubic-bezier(.22,1,.36,1)}#__cur.down{transform:scale(.7)}.__ring{position:fixed;width:50px;height:50px;margin:-25px 0 0 -25px;border-radius:50%;border:2.5px solid rgba(212,242,74,.95);z-index:2147483646;pointer-events:none;animation:__r .6s ease-out forwards}@keyframes __r{from{transform:scale(.3);opacity:1}to{transform:scale(1.6);opacity:0}}';
  document.head.appendChild(s);
  const c = document.createElement('div'); c.id = '__cur'; document.body.appendChild(c);
})()`;

/** Helpers bound to one page. */
function driver(page, view) {
  const js = (fn, arg) => page.evaluate(fn, arg);
  const d = {
    page,
    view,
    overlay: () => page.evaluate(OVERLAY),
    async glide(x, y, settle = 900) {
      await js(([x, y]) => { const k = document.getElementById("__cur"); if (k) { k.style.opacity = "1"; k.style.left = x + "px"; k.style.top = y + "px"; } }, [x, y]);
      await sleep(820);
      await page.mouse.move(x, y);
      await sleep(Math.max(0, settle - 820));
    },
    hide: () => js(() => { const k = document.getElementById("__cur"); if (k) k.style.opacity = "0"; }),
    async clickAt(x, y) {
      await js(([x, y]) => { const k = document.getElementById("__cur"); k?.classList.add("down"); const r = document.createElement("div"); r.className = "__ring"; r.style.left = x + "px"; r.style.top = y + "px"; document.body.appendChild(r); setTimeout(() => { k?.classList.remove("down"); r.remove(); }, 650); }, [x, y]);
      await page.mouse.down();
      await sleep(90);
      await page.mouse.up();
    },
    /** Glide to a locator's centre (scrolling it into view first if needed) and click it. */
    async press(loc, settle = 700) {
      loc = loc.first();
      await loc.waitFor({ state: "visible", timeout: 30000 });
      let b = await loc.boundingBox();
      if (!b || b.y < 70 || b.y + b.height > view.height - 20) {
        await d.scrollBy((b?.y ?? 0) - view.height * 0.55, 900);
        b = await loc.boundingBox();
      }
      const x = Math.round(b.x + b.width / 2), y = Math.round(b.y + b.height / 2);
      await d.glide(x, y, 1000);
      await d.clickAt(x, y);
      await sleep(settle);
    },
    scrollTo: (y, ms) => js(([y, ms]) => window.__ease(document.scrollingElement, "scrollTop", y, ms), [y, ms]),
    scrollBy: (dy, ms) => js(([dy, ms]) => window.__ease(document.scrollingElement, "scrollTop", document.scrollingElement.scrollTop + dy, ms), [dy, ms]),
    async rect(loc) {
      const b = await loc.first().boundingBox({ timeout: 2000 }).catch(() => null);
      return b ? { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) } : null;
    },
    async open(url, settle = 3500) {
      await page.goto(BASE + url, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
      await sleep(settle);
      await d.overlay();
      await page.mouse.move(view.width - 4, view.height - 4);
      const bad = await page.evaluate(() => /Application error|Something went wrong|could not be found/.test(document.body.innerText.slice(0, 600)));
      if (bad) log("WARN: page shows an error", url);
    },
    async type(text, cps = 12) {
      for (const ch of text) { await page.keyboard.insertText(ch); await sleep(1000 / cps + Math.random() * 30); }
    },
  };
  return d;
}

// ---------------------------------------------------------------- recording
let stopRec = null;
async function rec(d, name) {
  const dir = join(FRAMES, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const cdp = await d.page.context().newCDPSession(d.page);
  const frames = [];
  let active = true;
  cdp.on("Page.screencastFrame", (p) => {
    cdp.send("Page.screencastFrameAck", { sessionId: p.sessionId }).catch(() => {});
    if (!active) return;
    const file = join(dir, `f${String(frames.length).padStart(5, "0")}.jpg`);
    writeFileSync(file, Buffer.from(p.data, "base64"));
    frames.push({ file, t: p.metadata.timestamp });
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 90, everyNthFrame: 1, maxWidth: d.view.width * SCALE, maxHeight: d.view.height * SCALE });
  meta[name] = { deviceScale: SCALE, viewport: d.view, rects: {} };
  mark(`${name}:start`);
  stopRec = async () => {
    mark(`${name}:end`);
    active = false;
    await cdp.send("Page.stopScreencast").catch(() => {});
    if (frames.length) frames.push({ file: frames[frames.length - 1].file, t: Date.now() / 1000 });
    writeFileSync(join(dir, "frames.json"), JSON.stringify(frames));
    const span = frames.length > 1 ? frames[frames.length - 1].t - frames[0].t : 0;
    log(`${name}: ${frames.length} frames over ${span.toFixed(1)}s`);
    await cdp.detach().catch(() => {});
    stopRec = null;
  };
}
const endRec = async () => { if (stopRec) await stopRec(); };
const R = async (clip, key, d, loc) => { meta[clip].rects[key] = await d.rect(loc); };
const still = async (d, name) => { await d.page.screenshot({ path: join(STILLS, `${name}.png`) }); log("still", name); };


// ---------------------------------------------------------------- helpers for the workbench
const bodyText = (d) => d.page.evaluate(() => document.body.innerText);
const count = (s, t) => s.split(t).length - 1;
/** Wait until `text` appears more times than it does now (a new feed entry), then mark. */
async function waitNew(d, text, key, base, ms = 150000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (count(await bodyText(d), text) > base) { await settle(d); if (key) mark(key); return; }
    await sleep(250);
  }
  throw new Error(`timed out waiting for "${text}"`);
}
/** Until no spinner and no button reads "…" (the transaction has confirmed or reverted). */
async function settle(d, ms = 150000) {
  const t0 = Date.now();
  let quiet = 0;
  while (quiet < 2 && Date.now() - t0 < ms) {
    const busy = await d.page.evaluate(() => !!document.querySelector(".animate-spin") || [...document.querySelectorAll("main button")].some((b) => /…$/.test(b.innerText.trim())));
    quiet = busy ? 0 : quiet + 1;
    await sleep(200);
  }
}
async function waitBody(d, re, ms = 120000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (re.test(await bodyText(d))) return; await sleep(250); }
  throw new Error(`timed out waiting for ${re}`);
}
const baseOf = async (d, text) => count(await bodyText(d), text);
const btn = (d, name, exact = false) => d.page.getByRole("button", { name, exact }).filter({ hasNot: d.page.locator("[disabled]") });
/** Wait for an enabled button, glide to it, mark, click. */
async function tap(d, clip, name, key, { exact = false, settle = 400 } = {}) {
  const loc = d.page.getByRole("button", { name, exact }).first();
  await loc.waitFor({ state: "visible", timeout: 60000 });
  for (let i = 0; i < 120 && (await loc.isDisabled()); i++) await sleep(500);
  const box = await loc.boundingBox();
  if (!box || box.y < 70 || box.y + box.height > 880) { await d.scrollBy((box?.y ?? 0) - 430, 800); await sleep(250); }
  if (clip && key) meta[clip].rects[key] = await d.rect(loc);
  const card = loc.locator("xpath=ancestor::section[1]");
  if (clip && key && (await card.count())) meta[clip].rects[key + "_card"] = await d.rect(card);
  await d.press(loc, 0);
  if (key) mark(key);
  await sleep(settle);
}
async function nav(d, label) {
  await d.press(d.page.locator(".sb-link").filter({ hasText: label }), 900);
  await d.scrollTo(0, 400);
  await sleep(300);
}
const feedRect = async (clip, d) => { meta[clip].rects.feed = await d.rect(d.page.locator("h2", { hasText: "Transaction Feed" }).locator("xpath=ancestor::div[contains(@class,'p-5')][1]")); };

// ---------------------------------------------------------------- the story
const CLIPS = {};

CLIPS.landing = async ({ desk: d }) => {
  await d.open("/", 3500);
  await rec(d, "landing");
  await R("landing", "hero", d, d.page.locator("h1").first());
  await sleep(1200);
  await d.glide(520, 420, 900); await d.glide(980, 520, 900); await d.glide(1250, 380, 900);
  await d.clickAt(1250, 380); mark("landing_pulse");
  await sleep(1400);
  await d.glide(700, 600, 900); await d.clickAt(700, 600);
  await sleep(1500);
  await d.hide();
  await d.scrollTo(900, 3200);
  await sleep(1500);
  await d.scrollTo(0, 1600);
  await sleep(800);
  await endRec();
  await still(d, "landing");
};

CLIPS.wallet = async ({ desk: d }) => {
  const p = d.page;
  await tap(d, null, "Launch App");
  await p.locator("text=/steps done/").first().waitFor({ timeout: 30000 });
  await sleep(1500);
  await rec(d, "wallet");
  await sleep(800);
  await tap(d, "wallet", /Connect wallet/, "wallet_open", { settle: 0 });
  await p.locator(".wm-panel").waitFor({ timeout: 15000 });
  await R("wallet", "modal", d, p.locator(".wm-panel"));
  await sleep(3800);
  await p.keyboard.press("Escape"); mark("wallet_close");
  await sleep(1000);
  await endRec();
};

CLIPS.deploy = async ({ desk: d }) => {
  const p = d.page;
  await rec(d, "deploy");
  await R("deploy", "strip", d, p.getByRole("button", { name: "Fund", exact: true }).first().locator("xpath=ancestor::div[contains(@class,'grid')][1]"));
  await sleep(600);
  await tap(d, "deploy", "Fund", "deploy_fund1", { exact: true, settle: 300 });
  await settle(d); mark("deploy_fund1_done");
  await sleep(2500);
  const f2 = p.getByRole("button", { name: "Fund", exact: true });
  if (await f2.count()) await tap(d, "deploy", "Fund", "deploy_fund2", { exact: true, settle: 300 });
  await settle(d);
  mark("deploy_funded");
  await nav(d, "Vaults");
  await sleep(500);
  const base = await baseOf(d, "Vault A");
  await tap(d, "deploy", /Deploy Vault A/, "deploy_click", { settle: 0 });
  await d.hide();
  await waitNew(d, "Vault A", "deploy_done", base);
  await sleep(1200);
  await feedRect("deploy", d);
  await sleep(2500);
  await endRec();
  await still(d, "deploy");
};

CLIPS.agent = async ({ desk: d }) => {
  await nav(d, "Agents");
  await rec(d, "agent");
  await sleep(900);
  await tap(d, "agent", "Add agent and set policy", "agent_policy", { settle: 0 });
  await d.hide();
  await waitBody(d, /Replace the agent policy/);
  await settle(d); mark("agent_policy_done");
  await sleep(1200);
  let b = await baseOf(d, "Agent sends 25 XLM");
  await tap(d, "agent", "Send", "agent_send", { exact: true, settle: 0 });
  await d.hide();
  await waitNew(d, "Agent sends 25 XLM", "agent_sent", b);
  await sleep(1500);
  b = await baseOf(d, "ExceedsDailyLimit");
  await tap(d, "agent", "Try 90 XLM", "agent_try", { settle: 0 });
  await d.hide();
  await waitNew(d, "ExceedsDailyLimit", "agent_refused", b);
  await feedRect("agent", d);
  await sleep(3000);
  await endRec();
  await still(d, "agent");
};

CLIPS.paid = async ({ desk: d }) => {
  await rec(d, "paid");
  await sleep(600);
  let b = await baseOf(d, "recorded on-chain");
  await tap(d, "paid", "Pay and record receipt", "paid_click", { settle: 0 });
  await d.hide();
  await waitNew(d, "recorded on-chain", "paid_done", b);
  await sleep(1200);
  b = await baseOf(d, "ReceiptAlreadyRecorded");
  await tap(d, "paid", "Replay last receipt", "paid_replay", { settle: 0 });
  await d.hide();
  await waitNew(d, "ReceiptAlreadyRecorded", "paid_refused", b);
  await feedRect("paid", d);
  await sleep(2500);
  await endRec();
};

CLIPS.signers = async ({ desk: d }) => {
  await nav(d, "Signers");
  await rec(d, "signers");
  await sleep(700);
  await tap(d, "signers", "Add a root key", "signers_root", { settle: 0 });
  await d.hide();
  await d.page.getByRole("button", { name: "Require 2 of 2" }).waitFor({ timeout: 90000 });
  for (let i = 0; i < 180 && (await d.page.getByRole("button", { name: "Require 2 of 2" }).isDisabled()); i++) await sleep(500);
  await settle(d); mark("signers_root_done");
  await tap(d, "signers", "Require 2 of 2", "signers_2of2", { settle: 0 });
  await d.hide();
  for (let i = 0; i < 180 && (await d.page.getByRole("button", { name: /Appoint 3 guardians/ }).isDisabled()); i++) await sleep(500);
  await settle(d); mark("signers_2of2_done");
  await tap(d, "signers", /Appoint 3 guardians/, "signers_guard", { settle: 0 });
  await d.hide();
  await waitBody(d, /2-of-3/);
  await settle(d); mark("signers_done");
  await sleep(2500);
  await endRec();
  await still(d, "signers");
};

CLIPS.lock = async ({ desk: d }) => {
  await nav(d, "Lock and recovery");
  await rec(d, "lock");
  await sleep(900);
  const ck = d.page.locator("text=/Before you lock/").first();
  if (await ck.count()) await R("lock", "checklist", d, ck.locator("xpath=.."));
  await sleep(1500);
  await tap(d, "lock", "Quantum Lock this vault", "lock_click", { settle: 0 });
  await d.hide();
  await waitBody(d, /Quantum locked/i);
  await settle(d); mark("lock_done");
  await sleep(1500);
  let b = await baseOf(d, "QuantumLocked");
  await tap(d, "lock", "Try the Ed25519 key", "lock_ed", { settle: 0 });
  await waitNew(d, "QuantumLocked", "lock_ed_refused", b);
  await sleep(900);
  b = await baseOf(d, "ThresholdNotMet");
  await tap(d, "lock", "Try one signature short", "lock_short", { settle: 0 });
  await waitNew(d, "ThresholdNotMet", "lock_short_refused", b);
  await sleep(900);
  b = await baseOf(d, "ML-DSA-65 signed root transfer");
  await tap(d, "lock", "Sign with ML-DSA-65 and send", "lock_send", { settle: 0 });
  await d.hide();
  await waitNew(d, "ML-DSA-65 signed root transfer", "lock_sent", b);
  await feedRect("lock", d);
  await sleep(2500);
  await endRec();
  await still(d, "lock");
};

CLIPS.recover = async ({ desk: d }) => {
  await rec(d, "recover");
  await sleep(600);
  await tap(d, "recover", "Freeze (1 guardian)", "rec_freeze", { settle: 0 });
  await d.hide();
  await waitBody(d, /frozen/i);
  await settle(d); mark("rec_frozen");
  await sleep(900);
  const b = await baseOf(d, "Frozen");
  await tap(d, "recover", "Try an agent spend", "rec_try", { settle: 0 });
  await waitNew(d, "Frozen", "rec_try_refused", b);
  await sleep(900);
  await tap(d, "recover", "Recover: install new root", "rec_recover", { settle: 0 });
  await d.hide();
  for (let i = 0; i < 180 && (await d.page.getByRole("button", { name: "Unfreeze" }).isDisabled().catch(() => true)); i++) await sleep(500);
  await settle(d); mark("rec_recovered");
  await tap(d, "recover", "Unfreeze", "rec_unfreeze", { settle: 0 });
  await d.hide();
  await waitBody(d, /ACTIVE/);
  await settle(d); mark("rec_active");
  await feedRect("recover", d);
  await sleep(2500);
  await endRec();
};

CLIPS.fleet = async ({ desk: d }) => {
  await nav(d, "Fleet");
  await rec(d, "fleet");
  await sleep(900);
  await tap(d, "fleet", "Publish attestation", "fleet_attest", { settle: 0 });
  await d.hide();
  await waitBody(d, /is_quantum_safe → true/i);
  await settle(d); mark("fleet_attested");
  await sleep(1500);
  await d.scrollBy(520, 1800);
  mark("fleet_scrolled");
  await sleep(2500);
  await endRec();
  await still(d, "fleet");
};

CLIPS.scanner = async ({ desk: d }) => {
  await nav(d, "Exposure scanner");
  await rec(d, "scanner");
  await sleep(900);
  await tap(d, "scanner", "Scan", "scan_click", { exact: true, settle: 0 });
  await d.hide();
  await waitBody(d, /QUANTUM-LOCKED/i);
  await settle(d); mark("scan_done");
  await sleep(1200);
  await d.scrollBy(300, 1500);
  await sleep(2000);
  await endRec();
  await still(d, "scanner");
};

CLIPS.overview = async ({ desk: d }) => {
  await nav(d, "Overview");
  await rec(d, "overview");
  await sleep(1200);
  mark("overview_in");
  await d.scrollBy(380, 2600);
  await sleep(2200);
  await endRec();
  await still(d, "overview");
};

// ---------------------------------------------------------------- run
const browser = await chromium.launch({ channel: "chrome", args: ["--hide-scrollbars", "--force-device-scale-factor=2"] });
const ctx = await browser.newContext({ viewport: DESK, deviceScaleFactor: SCALE });
const desk = driver(await ctx.newPage(), DESK);
const errors = [];
desk.page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)));
const hardStop = setTimeout(() => { log("HARD TIMEOUT"); process.exit(2); }, 1_500_000);
try {
  for (const name of ALL.filter((c) => ONLY.includes(c))) {
    log("clip", name);
    try { await CLIPS[name]({ desk }); } catch (e) { log(`CLIP ${name} FAILED`, e.message.split("\n")[0]); await endRec(); }
    save();
  }
} finally {
  save();
  if (errors.length) log("page errors:", errors.slice(0, 8).join("\n"));
  clearTimeout(hardStop);
  await browser.close();
}
