#!/usr/bin/env node
// Records smooth 1920x1080 / 30 fps MP4 walkthroughs of the live site, plus GitHub screenshots.
//
// Why frame stepping: software-rendered headless Chrome cannot screencast 1080p in real time at 30 fps. So every
// output frame is rendered on demand: scroll position, typed text, cursor and CSS animations (via the Web Animations
// API) are set for that exact frame time, screenshotted, and ffmpeg assembles the sequence at a constant 30 fps.
//
// Usage: node scripts/video/record.mjs [scene ...]     scenes: intake slab cert lodash-cert shots   (default: all that apply)
// Env:   LAZARUS_SITE (default https://lazarus-iota.vercel.app), CHROME_PATH, LODASH_RUN_ID (for lodash-cert)
import { chromium } from 'playwright-core';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, linkSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../..');
const OUT = resolve(ROOT, 'video-assets');
const SITE = process.env.LAZARUS_SITE ?? 'https://lazarus-iota.vercel.app';
const CHROME = process.env.CHROME_PATH ?? '/usr/bin/google-chrome';
const W = 1920, H = 1080, FPS = 30;
const OBJECT_PATH_RUN = '2026-11-29T20-04-18-639Z';
const REPO = 'https://github.com/Muhammad-Tayyab-Bhutto/lazarus';

const ease = (t) => t * t * (3 - 2 * t); // smoothstep
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function launch() {
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--hide-scrollbars', '--no-sandbox', '--font-render-hinting=none'] });
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, colorScheme: 'dark', locale: 'en-US' });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  return { browser, ctx, page, cdp };
}

class Recorder {
  constructor(name, page, cdp) {
    this.name = name; this.page = page; this.cdp = cdp;
    this.dir = resolve(OUT, `.frames-${name}`);
    rmSync(this.dir, { recursive: true, force: true }); mkdirSync(this.dir, { recursive: true });
    this.n = 0; this.pageStart = 0; this.prevFile = null; this.prevKey = null; this.rendered = 0;
  }
  async open(url) {
    await this.page.goto(url, { waitUntil: 'networkidle' });
    await this.page.evaluate(() => document.fonts.ready);
    await this.installCursor();
    this.pageStart = this.n;
  }
  async installCursor() {
    await this.page.evaluate(() => {
      if (document.getElementById('__cur')) return;
      const c = document.createElement('div');
      c.id = '__cur';
      c.style.cssText = 'position:fixed;left:0;top:0;width:32px;height:32px;z-index:2147483647;pointer-events:none;transform:translate(-100px,-100px);filter:drop-shadow(0 2px 3px rgba(0,0,0,.7))';
      c.innerHTML = '<svg width="28" height="28" viewBox="0 0 24 24"><path d="M3 2l7 19 3-8 8-3z" fill="#fff" stroke="#07090a" stroke-width="1.4" stroke-linejoin="round"/></svg>';
      document.documentElement.appendChild(c);
      window.__cursor = { x: -100, y: -100 };
      window.__setCursor = (x, y) => { window.__cursor = { x, y }; c.style.transform = `translate(${x}px,${y}px)`; };
    });
  }
  /** Emits one video frame (1/30 s). Static frames are hard-linked from the previous one instead of re-rendered. */
  async frame() {
    const t = ((this.n - this.pageStart) * 1000) / FPS;
    const st = await this.page.evaluate((t) => {
      for (const a of document.getAnimations()) { a.pause(); a.currentTime = t; }
      const hb = document.querySelector('.hb-scroll');
      let anim = false;
      if (hb) { const r = hb.getBoundingClientRect(); anim = r.bottom > 0 && r.top < innerHeight; }
      return { y: Math.round(scrollY * 100) / 100, anim, v: document.querySelector('input')?.value ?? '', c: window.__cursor ? [window.__cursor.x, window.__cursor.y] : null, u: location.pathname, h: document.body.innerText.length };
    }, t);
    const key = JSON.stringify({ ...st, anim: undefined }) + (st.anim ? `@${t}` : '');
    const file = resolve(this.dir, `${String(this.n + 1).padStart(6, '0')}.jpg`);
    if (key === this.prevKey && this.prevFile) linkSync(this.prevFile, file);
    else {
      const r = await this.cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 94, optimizeForSpeed: true });
      writeFileSync(file, Buffer.from(r.data, 'base64')); this.rendered++;
    }
    this.prevKey = key; this.prevFile = file; this.n++;
    if (this.n % 60 === 0) console.log(`[${this.name}] ${(this.n / FPS).toFixed(1)}s of video, ${this.rendered} rendered`);
  }
  async hold(seconds) { for (let i = 0; i < Math.round(seconds * FPS); i++) await this.frame(); }
  async scrollTo(targetY, seconds) {
    const y0 = await this.page.evaluate(() => scrollY);
    const frames = Math.max(1, Math.round(seconds * FPS));
    for (let i = 1; i <= frames; i++) {
      await this.page.evaluate((y) => window.scrollTo(0, y), y0 + (targetY - y0) * ease(i / frames));
      await this.frame();
    }
  }
  async moveCursor(x, y, seconds) {
    const [x0, y0] = await this.page.evaluate(() => [window.__cursor.x, window.__cursor.y]);
    const frames = Math.max(1, Math.round(seconds * FPS));
    for (let i = 1; i <= frames; i++) {
      const e = ease(i / frames), cx = x0 + (x - x0) * e, cy = y0 + (y - y0) * e;
      await this.page.evaluate(([a, b]) => window.__setCursor(a, b), [cx, cy]);
      await this.page.mouse.move(cx, cy); // real hover styles
      await this.frame();
    }
  }
  async encode(file) {
    mkdirSync(OUT, { recursive: true });
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', resolve(this.dir, '%06d.jpg'),
      '-vf', 'format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-r', String(FPS), '-movflags', '+faststart', '-an', resolve(OUT, file)], { stdio: 'inherit' });
    rmSync(this.dir, { recursive: true, force: true });
    console.log(`[${this.name}] wrote ${file}: ${this.n} frames, ${(this.n / FPS).toFixed(1)} s, ${this.rendered} rendered`);
  }
}

const center = async (page, selector) => {
  const b = await page.locator(selector).first().boundingBox();
  return [b.x + b.width / 2, b.y + b.height / 2];
};
const pageHeight = (page) => page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
const sectionTop = (page, id) => page.evaluate((id) => document.getElementById(id).getBoundingClientRect().top + scrollY - 120, id);

const scenes = {
  // 1. intake -> typing lodash.set -> live autopsy result
  async intake() {
    const { browser, page, cdp } = await launch();
    const rec = new Recorder('intake', page, cdp);
    await rec.open(`${SITE}/`);
    await rec.hold(2.5);
    const [ix, iy] = await center(page, '#q');
    await rec.moveCursor(ix - 120, iy, 1.0);
    await page.mouse.click(ix - 120, iy);
    await rec.hold(0.4);
    for (const ch of 'lodash.set') { await page.keyboard.type(ch); for (let i = 0; i < 3; i++) await rec.frame(); }
    await rec.hold(0.8);
    const [bx, by] = await center(page, 'button[type=submit]');
    await rec.moveCursor(bx, by, 0.9);
    await rec.hold(0.4);
    // Hold the "autopsy in progress" screen for ~1.6 s of video even though the live autopsy answers faster.
    const clickAt = rec.n; const HOLD_FRAMES = Math.round(1.6 * FPS);
    await page.route(/\/slab\/lodash\.set/, async (route) => { while (rec.n < clickAt + HOLD_FRAMES) await sleep(40); await route.continue(); });
    await page.mouse.click(bx, by);
    for (let i = 0; i < 900; i++) { await rec.frame(); if (await page.getByText('Cause of death').isVisible().catch(() => false)) break; }
    await rec.installCursor();
    await rec.moveCursor(1500, 760, 0.8); // park the pointer away from the content
    await rec.hold(2.4);
    await rec.scrollTo(await sectionTop(page, 'cve'), 3.2);
    await rec.hold(3.0);
    await rec.encode('video-01-intake-to-lodash.set-autopsy.mp4');
    await browser.close();
  },

  // 2. object-path slab
  async slab() {
    const { browser, page, cdp } = await launch();
    const rec = new Recorder('slab', page, cdp);
    await rec.open(`${SITE}/slab/object-path`);
    await rec.hold(3.5);
    await rec.scrollTo(Math.min(await pageHeight(page), 700), 5);
    await rec.hold(2);
    await rec.scrollTo(await pageHeight(page), 4);
    await rec.hold(2);
    await rec.encode('video-02-object-path-slab.mp4');
    await browser.close();
  },

  // 3. object-path certificate, slow scroll top to bottom
  async cert() { await certScene('cert', `${SITE}/cert/object-path/${OBJECT_PATH_RUN}`, 'video-03-object-path-certificate-scroll.mp4'); },

  // 4. lodash.set certificate (needs the run to exist and be deployed)
  async 'lodash-cert'() {
    const id = process.env.LODASH_RUN_ID ?? latestRun('lodash.set');
    if (!id) { console.log('[lodash-cert] skipped: no lodash.set certificate exists yet (finish the Crew run, certify, `pnpm fixtures`, deploy, then re-run)'); return; }
    await certScene('lodash-cert', `${SITE}/cert/lodash.set/${id}`, 'video-04-lodash.set-certificate-scroll.mp4');
  },

  // GitHub screenshots
  async shots() {
    const { browser, page } = await launch();
    const shots = [
      ['shot-github-draft-pr-126-object-path.png', 'https://github.com/mariocasciaro/object-path/pull/126', 'Resurrect'],
      ['shot-github-actions-green-object-path.png', 'https://github.com/Muhammad-Tayyab-Bhutto/object-path/actions/runs/46655562465', 'test (24)'],
      ['shot-github-lazarus-dot-kiro-folder.png', `${REPO}/tree/main/.kiro`, 'agents'],
    ];
    mkdirSync(OUT, { recursive: true });
    for (const [file, url, expect] of shots) {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 }); // GitHub never goes network-idle
      await page.getByText(expect).first().waitFor({ timeout: 30000 }).catch(() => console.log(`[shots] warning: "${expect}" not found on ${url}`));
      await sleep(2500);
      await page.screenshot({ path: resolve(OUT, file), type: 'png' });
      console.log(`[shots] wrote ${file}`);
    }
    await browser.close();
  },
};

function latestRun(slug) {
  const dir = resolve(ROOT, 'runs', slug);
  if (!existsSync(dir)) return undefined;
  return readdirSync(dir).filter((f) => f.endsWith('.certificate.json')).map((f) => f.replace('.certificate.json', '')).sort().at(-1);
}

async function certScene(name, url, file) {
  const { browser, page, cdp } = await launch();
  const rec = new Recorder(name, page, cdp);
  await rec.open(url);
  await rec.hold(3.5); // heartbeat pulses at the top
  const dist = await pageHeight(page);
  await rec.scrollTo(dist, Math.max(18, dist / 45)); // about 45 px per second
  await rec.hold(2.5);
  await rec.encode(file);
  await browser.close();
}

const requested = process.argv.slice(2);
const all = ['intake', 'slab', 'cert', 'lodash-cert', 'shots'];
const todo = requested.length ? requested : all;
if (todo.length > 1) {
  // one process per scene so the software renderer uses several cores
  mkdirSync(OUT, { recursive: true });
  const codes = await Promise.all(todo.map((s) => new Promise((res) => spawn(process.execPath, [import.meta.filename, s], { stdio: 'inherit' }).on('exit', res))));
  process.exit(codes.some((c) => c !== 0) ? 1 : 0);
} else {
  const s = scenes[todo[0]];
  if (!s) { console.error(`unknown scene ${todo[0]}; choose from ${all.join(', ')}`); process.exit(2); }
  await s();
}
