/**
 * Generates store listing images into ../store/ using the real built extension.
 *   pnpm build && STORE_ASSETS=1 pnpm test:e2e store-assets
 */
import { test, expect, chromium, type BrowserContext, type Page } from '@playwright/test';
import { copyFileSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { unzipSync } from 'fflate';

const EXT = path.resolve(import.meta.dirname, '../.output/chrome-mv3');
const OUT = path.resolve(import.meta.dirname, '../../store');
const SHOTS = path.join(OUT, 'screenshots');

test.skip(!process.env.STORE_ASSETS, 'set STORE_ASSETS=1 to generate store images');
test.setTimeout(180_000);

let ctx: BrowserContext;
let extId: string;
let server: http.Server;
let base: string;

test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  const html = readFileSync(path.join(import.meta.dirname, 'store/demo.html'));
  server = http.createServer((_q, s) => {
    s.writeHead(200, { 'content-type': 'text/html' });
    s.end(html);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  ctx = await chromium.launchPersistentContext(mkdtempSync(path.join(tmpdir(), 'si-store-')), {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    colorScheme: 'dark',
    acceptDownloads: true,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  let [sw] = ctx.serviceWorkers();
  sw ??= await ctx.waitForEvent('serviceworker');
  extId = new URL(sw.url()).host;
});
test.afterAll(async () => {
  await ctx?.close();
  server?.close();
});

async function ext<T>(fn: string, arg?: unknown): Promise<T> {
  const p = await ctx.newPage();
  await p.goto(`chrome-extension://${extId}/library.html`);
  const r = await p.evaluate(new Function('arg', `return (${fn})(arg)`) as (a: unknown) => Promise<T>, arg);
  await p.close();
  return r;
}

async function circle(page: Page, box: { x: number; y: number; width: number; height: number }, pad = 28) {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const rx = box.width / 2 + pad;
  const ry = box.height / 2 + pad * 0.7;
  await page.mouse.move(cx + rx, cy - 4);
  await page.mouse.down();
  for (let i = 1; i <= 44; i++) {
    const a = (i / 44) * Math.PI * 2.15;
    await page.mouse.move(cx + rx * Math.cos(a), cy + ry * Math.sin(a) - 4 * Math.cos(a / 2));
  }
  await page.mouse.up();
}

test('generate store screenshots + promo tiles', async () => {
  const page = await ctx.newPage();
  await page.goto(base + '/');
  await page.bringToFront();
  const tabId = await ext<number>(`async (u) => (await chrome.tabs.query({})).find(t => t.url && t.url.startsWith(u))?.id`, base);
  await ext(`(p) => chrome.runtime.sendMessage({ type: 'session:start', target: 'bg', payload: p })`, { tabId, url: page.url(), reviewer: 'Ada (Design)', name: 'Lumen homepage review' });
  const dock = page.locator('.si-dock');
  await expect(dock).toBeVisible();
  const composer = page.locator('.si-composer');

  // ---- issue 1: circle + arrow + note on the hero CTA
  const cta = (await page.locator('#hero-cta').boundingBox())!;
  await dock.getByRole('button', { name: 'Circle an issue' }).click();
  await expect(page.locator('.si-annotator')).toBeVisible();
  await circle(page, cta);
  await page.keyboard.press('a');
  await page.mouse.move(cta.x + 330, cta.y + 150);
  await page.mouse.down();
  await page.mouse.move(cta.x + cta.width + 40, cta.y + cta.height + 10, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.press('t');
  await page.mouse.click(cta.x + 300, cta.y + 172);
  await page.keyboard.type('Bigger + brand red');
  await page.keyboard.press('Enter');
  await page.mouse.move(1100, 700);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, '2-circle-it.png') });
  await page.keyboard.press('Enter');
  await expect(composer).toBeVisible();
  await composer.getByRole('button', { name: 'High' }).click();
  await composer.locator('textarea').fill('Make the hero button bigger (48px tall) and use our brand red so it stands out from "Book a demo".');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(SHOTS, '3-say-it.png') });
  await composer.getByRole('button', { name: /Save issue/ }).click();
  await expect(page.locator('.si-toast')).toContainText('Issue #1 saved');

  // ---- issue 2: pick the Pro plan
  await dock.getByRole('button', { name: 'Pick an element' }).click();
  const pro = (await page.locator('#pro').boundingBox())!;
  await expect(async () => {
    await page.mouse.move(pro.x + 30, pro.y + 20);
    await page.mouse.move(pro.x + 34, pro.y + 22);
    await expect(page.locator('.si-hl-tag')).toContainText('#pro', { timeout: 300 });
  }).toPass({ timeout: 5000 });
  await page.screenshot({ path: path.join(SHOTS, '4-pick-element.png') });
  await page.mouse.click(pro.x + 34, pro.y + 22);
  await expect(page.locator('.si-annotator')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(composer).toBeVisible();
  await composer.getByRole('button', { name: 'Add' }).click();
  await composer.locator('textarea').fill('Add a "Most popular" badge to the Pro plan.');
  await composer.getByRole('button', { name: /Save issue/ }).click();
  await expect(page.locator('.si-toast')).toContainText('Issue #2 saved');

  // ---- issue 3: circle the headline
  const h1 = (await page.locator('h1').boundingBox())!;
  await dock.getByRole('button', { name: 'Circle an issue' }).click();
  await expect(page.locator('.si-annotator')).toBeVisible();
  await circle(page, h1, 18);
  await page.keyboard.press('Enter');
  await expect(composer).toBeVisible();
  await composer.getByRole('button', { name: 'Remove' }).click();
  await composer.locator('textarea').fill('Shorten the headline to one line: "Analytics your team understands".');
  await composer.getByRole('button', { name: /Save issue/ }).click();
  await expect(dock.locator('.si-badge')).toHaveText('3');

  // ---- dock + drawer
  await page.waitForTimeout(3200); // let the toast fade
  await dock.getByRole('button', { name: 'Issues' }).click();
  await expect(page.locator('.si-drawer .si-item')).toHaveCount(3);
  await page.mouse.move(1100, 760);
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(SHOTS, '1-review-any-site.png') });
  await page.locator('.si-drawer').getByRole('button', { name: 'Close' }).click();

  // ---- finish → review page
  const reviewP = ctx.waitForEvent('page', (p) => p.url().includes('/review.html'));
  await dock.getByRole('button', { name: 'Finish & export' }).click();
  await page.locator('.si-pop').getByRole('button', { name: 'Finish' }).click();
  const review = await reviewP;
  await review.setViewportSize({ width: 1280, height: 800 });
  await review.waitForLoadState();
  await review.locator('.zipname input').fill('lumen-homepage-review');
  await review.getByRole('button', { name: /Export zip/ }).click();
  await expect(review.locator('.rv-done')).toBeVisible({ timeout: 30_000 });
  await review.waitForTimeout(600);
  await review.screenshot({ path: path.join(SHOTS, '5-finish-and-export.png') });

  // ---- what's inside: real pages of the exported human.pdf (rendered with macOS PDFKit)
  const file = await review.evaluate(async () => {
    for (let i = 0; i < 60; i++) {
      const [d] = await chrome.downloads.search({ orderBy: ['-startTime'], limit: 1 });
      if (d?.state === 'complete') return d.filename;
      await new Promise((r) => setTimeout(r, 250));
    }
    return null;
  });
  const dir = mkdtempSync(path.join(tmpdir(), 'si-report-'));
  const pdfBytes = unzipSync(new Uint8Array(readFileSync(file!)))['lumen-homepage-review/human.pdf'];
  expect(pdfBytes).toBeDefined();
  writeFileSync(path.join(dir, 'human.pdf'), pdfBytes!);
  copyFileSync(path.join(dir, 'human.pdf'), path.join(OUT, 'sample-human.pdf'));
  if (process.platform === 'darwin') {
    execFileSync('swift', [path.join(import.meta.dirname, 'store/render-pdf.swift'), path.join(dir, 'human.pdf'), dir]);
    const zp = await ctx.newPage();
    await zp.setViewportSize({ width: 1280, height: 800 });
    const pages = `p1=${encodeURIComponent(pathToFileURL(path.join(dir, 'page1.png')).href)}&p2=${encodeURIComponent(pathToFileURL(path.join(dir, 'page2.png')).href)}`;
    await zp.goto(pathToFileURL(path.join(import.meta.dirname, 'store/zip.html')).href + '#' + pages);
    await zp.waitForTimeout(800);
    await zp.screenshot({ path: path.join(SHOTS, '6-ai-ready-zip.png') });
  }

  // ---- promo tiles
  const promo = pathToFileURL(path.join(import.meta.dirname, 'store/promo.html')).href;
  const tile = await ctx.newPage();
  await tile.setViewportSize({ width: 440, height: 280 });
  await tile.goto(promo + '#tile');
  await tile.waitForTimeout(600);
  await tile.screenshot({ path: path.join(OUT, 'promo-small-440x280.png') });
  const mq = await ctx.newPage();
  await mq.setViewportSize({ width: 1400, height: 560 });
  await mq.goto(promo + '#marquee');
  await mq.waitForTimeout(600);
  await mq.screenshot({ path: path.join(OUT, 'promo-marquee-1400x560.png') });
});
