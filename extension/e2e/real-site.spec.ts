/**
 * Smoke test on a real website. Opt-in:
 *   SITE_URL=https://solarcorptech.com E2E_OUT=/tmp/out pnpm test:e2e real-site
 */
import { test, expect, chromium, type BrowserContext } from '@playwright/test';
import { mkdtempSync, readFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { strFromU8, unzipSync } from 'fflate';

const SITE = process.env.SITE_URL;
const EXT = path.resolve(import.meta.dirname, '../.output/chrome-mv3');
const OUT = process.env.E2E_OUT ?? mkdtempSync(path.join(tmpdir(), 'scoutissues-real-'));

test.skip(!SITE, 'set SITE_URL to run');
test.setTimeout(120_000);

let ctx: BrowserContext;
let extId: string;

test.beforeAll(async () => {
  ctx = await chromium.launchPersistentContext(mkdtempSync(path.join(tmpdir(), 'si-prof-')), {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
    args: [
      `--disable-extensions-except=${EXT}`,
      `--load-extension=${EXT}`,
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--auto-accept-this-tab-capture',
      `--auto-select-tab-capture-source-by-title=${process.env.SITE_TITLE ?? 'Solar'}`,
    ],
  });
  let [sw] = ctx.serviceWorkers();
  sw ??= await ctx.waitForEvent('serviceworker');
  extId = new URL(sw.url()).host;
});
test.afterAll(async () => ctx?.close());

async function ext<T>(fn: string, arg?: unknown): Promise<T> {
  const p = await ctx.newPage();
  await p.goto(`chrome-extension://${extId}/library.html`);
  const r = await p.evaluate(new Function('arg', `return (${fn})(arg)`) as (a: unknown) => Promise<T>, arg);
  await p.close();
  return r;
}

test('real site: circle, pick, voice note, clip, export', async () => {
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(SITE!, { waitUntil: 'networkidle' });
  await page.bringToFront();
  // dismiss onboarding tours / cookie banners if present
  for (const name of ['Skip', 'Accept', 'Got it', 'Close']) {
    const b = page.getByRole('button', { name, exact: true }).first();
    if (await b.isVisible().catch(() => false)) await b.click().catch(() => undefined);
  }
  await page.waitForTimeout(500);
  const tabId = await ext<number>(`async (u) => (await chrome.tabs.query({})).find(t => t.url && t.url.startsWith(u))?.id`, new URL(SITE!).origin);
  await ext(`(p) => chrome.runtime.sendMessage({ type: 'session:start', target: 'bg', payload: p })`, { tabId, url: page.url(), reviewer: 'QA bot' });

  const dock = page.locator('.si-dock');
  await expect(dock).toBeVisible();
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(OUT, '1-dock.png') });

  // ---- circle the first heading
  // a visible, in-viewport target
  const h = page.getByRole('link', { name: /sign up/i }).or(page.getByRole('button', { name: /sign up/i })).first();
  const hb = (await h.boundingBox())!;
  await dock.getByRole('button', { name: 'Circle an issue' }).click();
  await expect(page.locator('.si-annotator')).toBeVisible();
  const cx = hb.x + hb.width / 2;
  const cy = hb.y + hb.height / 2;
  await page.mouse.move(cx + hb.width / 2 + 40, cy);
  await page.mouse.down();
  for (let i = 1; i <= 40; i++) await page.mouse.move(cx + (hb.width / 2 + 40) * Math.cos((i / 40) * 6.4), cy + (hb.height / 2 + 24) * Math.sin((i / 40) * 6.4));
  await page.mouse.up();
  await page.keyboard.press('t');
  await page.mouse.click(cx + hb.width / 2 + 60, cy - 50);
  await page.keyboard.type('Too long?');
  await page.keyboard.press('Enter');
  await page.screenshot({ path: path.join(OUT, '2-annotate.png') });
  await page.keyboard.press('Enter');

  const composer = page.locator('.si-composer');
  await expect(composer).toBeVisible();
  // voice note: fake mic produces a tone; no speech-to-text in headless → audio-only note
  await composer.getByRole('button', { name: 'Record voice note' }).click();
  await page.waitForTimeout(1800);
  await page.screenshot({ path: path.join(OUT, '3-composer-recording.png') });
  await composer.getByRole('button', { name: 'Stop voice note' }).click();
  await expect(composer.locator('.si-voice-pill audio')).toBeVisible();
  await composer.getByRole('button', { name: 'High' }).click();
  await page.screenshot({ path: path.join(OUT, '4-composer-voice.png') });
  await composer.getByRole('button', { name: /Save issue/ }).click();
  await expect(page.locator('.si-toast')).toContainText('Issue #1 saved');

  // ---- pick a link/button and type text (no voice)
  await dock.getByRole('button', { name: 'Pick an element' }).click();
  const target = page.locator('nav a:visible, header a:visible').first();
  const tb = (await target.boundingBox())!;
  await page.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2);
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(OUT, '5-picker.png') });
  await page.mouse.click(tb.x + tb.width / 2, tb.y + tb.height / 2);
  await expect(page.locator('.si-annotator')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(composer).toBeVisible();
  await composer.getByRole('button', { name: 'Remove' }).click();
  await composer.locator('textarea').fill('Remove this link from the navigation.');
  await composer.getByRole('button', { name: /Save issue/ }).click();
  await expect(page.locator('.si-toast')).toContainText('Issue #2 saved');

  // ---- clip recording (best effort: depends on capture support in headless)
  let clipOk = false;
  const recorderP = ctx.waitForEvent('page', { predicate: (p) => p.url().includes('/recorder.html'), timeout: 5000 }).catch(() => null);
  await dock.getByRole('button', { name: 'Record a clip' }).click();
  try {
    const recorder = await recorderP;
    if (recorder) {
      // Chrome fallback / Firefox path: the recorder window asks to pick the tab
      await recorder.getByRole('button', { name: /Choose & start/ }).click();
      await page.bringToFront();
    }
    await expect(dock.locator('.si-rec-dot')).toBeVisible({ timeout: 8000 });
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(800);
    await page.locator('a:visible').nth(2).click({ trial: true }).catch(() => undefined);
    await page.mouse.click(10, 300);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(OUT, '6-recording.png') });
    await dock.getByRole('button', { name: 'Stop & describe' }).click();
    await expect(composer).toBeVisible({ timeout: 15000 });
    await page.screenshot({ path: path.join(OUT, '7-clip-composer.png') });
    await composer.locator('textarea').fill('Scrolling feels janky here.');
    await composer.getByRole('button', { name: /Save issue/ }).click();
    await expect(page.locator('.si-toast')).toContainText('Issue #3 saved');
    clipOk = true;
  } catch (e) {
    console.log('CLIP: recording not available in this environment →', String(e).split('\n')[0]);
    await page.screenshot({ path: path.join(OUT, '6-recording-failed.png') });
    await ext(`() => chrome.runtime.sendMessage({ type: 'rec:cancel', target: 'bg' })`).catch(() => undefined);
  }

  // ---- finish + export
  const reviewP = ctx.waitForEvent('page', (p) => p.url().includes('/review.html'));
  await page.locator('.si-dock').getByRole('button', { name: 'Finish & export' }).click();
  await page.locator('.si-pop').getByRole('button', { name: 'Finish' }).click();
  const review = await reviewP;
  await review.waitForLoadState();
  await review.waitForTimeout(800);
  await review.screenshot({ path: path.join(OUT, '8-review.png'), fullPage: true });
  // our UI must not leak into screenshots (dock lives at the right edge, mid-height)
  const leaks = await review.evaluate(async () => {
    const out: string[] = [];
    for (const [n, img] of [...document.querySelectorAll<HTMLImageElement>('.ic-shot img:not(.ic-crop)')].entries()) {
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const g = c.getContext('2d')!;
      g.drawImage(img, 0, 0);
      const k = img.naturalWidth / 1440;
      // dock spans x≈1370–1426, y≈300–600 (CSS px) — look for its vermilion primary button
      const d = g.getImageData(Math.round(1370 * k), Math.round(300 * k), Math.round(56 * k), Math.round(300 * k)).data;
      let red = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i]! > 200 && d[i + 1]! < 90 && d[i + 2]! < 70) red++;
      if (red > 50) out.push(`issue ${n + 1}: ${red} dock pixels`);
    }
    return out;
  });
  expect(leaks).toEqual([]);
  await review.getByRole('button', { name: /Export zip/ }).click();
  await expect(review.locator('.rv-done')).toBeVisible({ timeout: 30000 });
  const file = await review.evaluate(async () => {
    for (let i = 0; i < 60; i++) {
      const [d] = await chrome.downloads.search({ orderBy: ['-startTime'], limit: 1 });
      if (d?.state === 'complete') return d.filename;
      await new Promise((r) => setTimeout(r, 250));
    }
    return null;
  });
  copyFileSync(file!, path.join(OUT, 'real-site.zip'));
  const zip = unzipSync(new Uint8Array(readFileSync(file!)));
  const root = Object.keys(zip)[0]!.split('/')[0]! + '/';
  const doc = JSON.parse(strFromU8(zip[root + 'issues.json']!));
  expect(doc.issues.length).toBe(clipOk ? 3 : 2);
  // untouched voice note → audio is kept (source is 'audio', or 'transcript' if speech-to-text heard something)
  expect(['audio', 'transcript']).toContain(doc.issues[0].descriptionSource);
  expect(doc.issues[0].annotation.shapes.map((x: { kind: string }) => x.kind)).toEqual(['pen', 'text']);
  expect(doc.issues[0].elements[0].text).toMatch(/sign up/i);
  expect(doc.issues[0].assets.voice).toMatch(/voice\.webm$/);
  expect(zip[root + doc.issues[0].assets.voice]!.length).toBeGreaterThan(1000);
  expect(doc.issues[1]).toMatchObject({ type: 'remove', descriptionSource: 'typed' });
  // clicks on our own UI never end up in the trail / clip markers
  expect(strFromU8(zip[root + 'session.json']!)).not.toContain('scoutissues-ui');
  if (clipOk) {
    expect(doc.issues[2].assets.clip).toMatch(/clip\.webm$/);
    expect(zip[root + doc.issues[2].assets.clip]!.length).toBeGreaterThan(5000);
  }
  console.log('RESULT', JSON.stringify({ issues: doc.issues.length, clipOk, files: Object.keys(zip).length, pageErrors: errors.length, out: OUT }));
});
