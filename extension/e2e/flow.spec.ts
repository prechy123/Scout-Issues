/**
 * End-to-end: load the built Chrome extension, review a fixture site, raise issues by
 * circling and by picking, then finish + export and verify the zip contents.
 *
 *   pnpm build && pnpm test:e2e
 */
import { test, expect, chromium, type BrowserContext, type Page } from '@playwright/test';
import { mkdtempSync, readFileSync, existsSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { startFixture } from './fixture';

const EXT = path.resolve(import.meta.dirname, '../.output/chrome-mv3');

let ctx: BrowserContext;
let extId: string;
let fixture: Awaited<ReturnType<typeof startFixture>>;
const downloadDir = process.env.E2E_OUT ?? mkdtempSync(path.join(tmpdir(), 'scoutissues-dl-'));

test.beforeAll(async () => {
  expect(existsSync(path.join(EXT, 'manifest.json')), 'run `pnpm build` first').toBe(true);
  fixture = await startFixture();
  ctx = await chromium.launchPersistentContext(mkdtempSync(path.join(tmpdir(), 'scoutissues-profile-')), {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1280, height: 800 },
    acceptDownloads: true,
    downloadsPath: downloadDir,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
  });
  let [sw] = ctx.serviceWorkers();
  sw ??= await ctx.waitForEvent('serviceworker');
  extId = new URL(sw.url()).host;
});

test.afterAll(async () => {
  await ctx?.close();
  fixture?.close();
});

/** Send a message to the background from an extension page (like the popup does). */
async function bg<T = unknown>(type: string, payload?: unknown): Promise<T> {
  const p = await ctx.newPage();
  await p.goto(`chrome-extension://${extId}/library.html`);
  const res = await p.evaluate(([type, payload]) => chrome.runtime.sendMessage({ type, payload, target: 'bg' }), [type, payload] as const);
  await p.close();
  return res as T;
}

async function tabIdFor(urlPrefix: string): Promise<number> {
  const p = await ctx.newPage();
  await p.goto(`chrome-extension://${extId}/library.html`);
  const id = await p.evaluate(async (prefix) => (await chrome.tabs.query({})).find((t) => t.url?.startsWith(prefix))?.id, urlPrefix);
  await p.close();
  return id!;
}

async function drawCircle(page: Page, cx: number, cy: number, rx: number, ry: number) {
  await page.mouse.move(cx + rx, cy);
  await page.mouse.down();
  for (let i = 1; i <= 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    await page.mouse.move(cx + rx * Math.cos(a), cy + ry * Math.sin(a));
  }
  await page.mouse.up();
}

test('review → circle + pick issues → finish → export zip', async () => {
  const page = await ctx.newPage();
  await page.goto(fixture.url + '/');
  await page.bringToFront();
  await expect(page).toHaveTitle(/Sign in/);

  // ---- start a review (what the popup does)
  const tabId = await tabIdFor(fixture.url);
  const session = await bg<{ id: string; host: string }>('session:start', { tabId, url: page.url(), reviewer: 'Ada (Design)', name: 'Acme login review' });
  expect(session.host).toBe('127.0.0.1');

  const dock = page.locator('.si-dock');
  await expect(dock).toBeVisible();

  // ---- generate signals: an uncaught error + a failed POST
  await page.click('#boom');
  await page.fill('input[name=email]', 'ada@acme.test');
  await page.fill('input[name=password]', 'super-secret-pw');
  await page.click('#signin');
  await page.waitForTimeout(1600); // let event batches flush

  // ---- issue 1: circle the sign-in button
  const btn = await page.locator('#signin').boundingBox();
  await dock.getByRole('button', { name: 'Circle an issue' }).click();
  await expect(page.locator('.si-annotator')).toBeVisible();
  await drawCircle(page, btn!.x + btn!.width / 2, btn!.y + btn!.height / 2, btn!.width / 2 + 30, btn!.height / 2 + 20);
  // an arrow and a note far away must not widen the target (regression from the live Chrome test)
  await page.keyboard.press('a');
  await page.mouse.move(btn!.x + 520, btn!.y + 160);
  await page.mouse.down();
  await page.mouse.move(btn!.x + btn!.width + 40, btn!.y + btn!.height / 2, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.press('t');
  await page.mouse.click(btn!.x + 520, btn!.y + 180);
  await page.keyboard.type('Make this bigger');
  await page.keyboard.press('Enter');
  await page.locator('.si-toolbar').getByRole('button', { name: /Describe/ }).click();

  const composer = page.locator('.si-composer');
  await expect(composer).toBeVisible();
  await expect(composer.locator('.si-dom')).toContainText(/signin|sign-in/);
  await composer.getByRole('button', { name: 'Change' }).click();
  await composer.getByRole('button', { name: 'High' }).click();
  await composer.locator('textarea').fill('Make the Sign in button full width and use our brand red.');
  await composer.getByRole('button', { name: /Save issue/ }).click();
  await expect(page.locator('.si-toast')).toContainText('Issue #1 saved');
  await expect(dock.locator('.si-badge')).toHaveText('1');
  // the digit must be visually centered in the badge
  const off = await dock.locator('.si-badge').evaluate((b) => {
    const r = b.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(b);
    const t = range.getBoundingClientRect();
    return { dx: Math.abs(r.x + r.width / 2 - (t.x + t.width / 2)), dy: Math.abs(r.y + r.height / 2 - (t.y + t.height / 2)) };
  });
  expect(off.dx).toBeLessThan(1.5);
  expect(off.dy).toBeLessThan(1.5);

  // ---- issue 2: pick the title element, add an arrow
  await dock.getByRole('button', { name: 'Pick an element' }).click();
  await expect(page.locator('.si-picker')).toBeVisible();
  const title = await page.locator('#title').boundingBox();
  // like a real cursor: keep moving until the picker (mounted async) has seen us
  await expect(async () => {
    await page.mouse.move(title!.x + 18, title!.y + title!.height / 2);
    await page.mouse.move(title!.x + 22, title!.y + title!.height / 2);
    await expect(page.locator('.si-hl-tag')).toContainText('h1#title', { timeout: 300 });
  }).toPass({ timeout: 5000 });
  const hl = await page.locator('.si-hl').boundingBox();
  expect(Math.abs(hl!.x - title!.x)).toBeLessThan(2);
  expect(Math.abs(hl!.width - title!.width)).toBeLessThan(2);
  await page.mouse.click(title!.x + 20, title!.y + title!.height / 2);
  await expect(page.locator('.si-annotator')).toBeVisible();
  await page.keyboard.press('a'); // arrow tool
  await page.mouse.move(title!.x + 300, title!.y + 120);
  await page.mouse.down();
  await page.mouse.move(title!.x + 200, title!.y + 40, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.press('Enter');
  await expect(composer).toBeVisible();
  await expect(composer.locator('.si-dom')).toContainText('#title');
  await composer.getByRole('button', { name: 'Add' }).click();
  await composer.locator('textarea').fill('Add the user’s first name: “Welcome back, Ada”.');
  await page.keyboard.press('Meta+Enter');
  await expect(page.locator('.si-toast')).toContainText('Issue #2 saved');

  // ---- issue 3 (to be deleted in the drawer)
  await dock.getByRole('button', { name: 'Circle an issue' }).click();
  await page.locator('.si-toolbar').getByRole('button', { name: /Skip marking/ }).click();
  await composer.locator('textarea').fill('Throwaway issue');
  await composer.getByRole('button', { name: /Save issue/ }).click();
  await expect(dock.locator('.si-badge')).toHaveText('3');
  await dock.getByRole('button', { name: 'Issues' }).click();
  const drawer = page.locator('.si-drawer');
  await expect(drawer.locator('.si-item')).toHaveCount(3);
  await drawer.getByRole('button', { name: 'Delete issue 3' }).click();
  await drawer.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(drawer.locator('.si-item')).toHaveCount(2);
  await drawer.getByRole('button', { name: 'Close' }).click();

  // ---- the dock survives navigation
  await page.click('#go');
  await expect(page).toHaveTitle(/Dashboard/);
  await expect(page.locator('.si-dock')).toBeVisible();
  await expect(page.locator('.si-dock .si-badge')).toHaveText('2');

  // ---- finish → review page opens
  const reviewPromise = ctx.waitForEvent('page', (p) => p.url().includes('/review.html'));
  await page.locator('.si-dock').getByRole('button', { name: 'Finish & export' }).click();
  await page.locator('.si-pop').getByRole('button', { name: 'Finish' }).click();
  const review = await reviewPromise;
  await expect(page.locator('.si-dock')).toHaveCount(0);
  await expect(review.locator('h1')).toContainText('2 issues');
  await expect(review.locator('.ic')).toHaveCount(2);

  // our own UI must not appear in captured screenshots: the dock area (right edge) should be page background
  const dockPixelIsBlank = await review.evaluate(async () => {
    const ok: boolean[] = [];
    for (const img of document.querySelectorAll<HTMLImageElement>('.ic-shot img:not(.ic-crop)')) {
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const g = c.getContext('2d')!;
      g.drawImage(img, 0, 0);
      // dock (right edge) and toast (bottom center) regions must be plain page background
      for (const [x, y] of [[img.naturalWidth - 30, img.naturalHeight / 2], [img.naturalWidth / 2, img.naturalHeight - 50]]) {
        const [r, gg, b] = g.getImageData(Math.round(x!), Math.round(y!), 1, 1).data;
        ok.push(r! > 240 && gg! > 240 && b! > 240);
      }
    }
    return ok.length > 0 && ok.every(Boolean);
  });
  expect(dockPixelIsBlank).toBe(true);

  // edit an issue on the review page
  await review.locator('.ic').nth(1).getByRole('button', { name: 'Critical' }).click();

  // ---- export
  await review.locator('.zipname input').fill('acme-login-review');
  await review.getByRole('button', { name: /Export zip/ }).click();
  await expect(review.locator('.rv-done')).toContainText('acme-login-review.zip');

  // locate the downloaded file through the downloads API
  const file = await review.evaluate(async () => {
    for (let i = 0; i < 40; i++) {
      const [d] = await chrome.downloads.search({ orderBy: ['-startTime'], limit: 1 });
      if (d?.state === 'complete') return d.filename;
      await new Promise((r) => setTimeout(r, 250));
    }
    return null;
  });
  expect(file).toBeTruthy();
  copyFileSync(file!, path.join(downloadDir, 'export.zip'));
  const zip = unzipSync(new Uint8Array(readFileSync(file!)));
  const names = Object.keys(zip);
  const root = 'acme-login-review/';
  // slim bundle: people get human.pdf, AI gets PROMPT.md + issues.json, plus per-issue media
  expect(names.filter((n) => !n.startsWith(root + 'issues/')).sort()).toEqual([root + 'PROMPT.md', root + 'human.pdf', root + 'issues.json']);
  const pdf = strFromU8(zip[root + 'human.pdf']!, true);
  expect(pdf.startsWith('%PDF-')).toBe(true);
  expect(Number(pdf.match(/\/Type \/Pages .*\/Count (\d+)/)?.[1])).toBeGreaterThanOrEqual(3); // cover + a page per issue
  expect(pdf.match(/\/Subtype \/Image/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
  const doc = JSON.parse(strFromU8(zip[root + 'issues.json']!));
  expect(doc.session).toMatchObject({ reviewer: 'Ada (Design)', site: '127.0.0.1', issueCount: 2 });
  expect(doc.issues).toHaveLength(2);

  const [i1, i2] = doc.issues;
  expect(i1).toMatchObject({ number: 1, type: 'change', priority: 'high', descriptionSource: 'typed' });
  expect(i1.description).toContain('full width');
  expect(i1.elements.some((e: { selector: string; text: string }) => /signin|sign-in/.test(e.selector) || e.text === 'Sign in')).toBe(true);
  for (const k of ['screenshot', 'crop']) expect(names).toContain(root + i1.assets[k]);
  expect(i1.assets.screenshot).toMatch(/screenshot\.jpg$/);
  expect(i1.env.browser.name).toMatch(/Chrom/);
  expect(i1.page.path).toBe('/');

  expect(i2).toMatchObject({ number: 2, type: 'add', priority: 'critical' });
  expect(i2.elements[0].selector).toContain('title');

  // signals captured before issue 1
  const consoleLog = JSON.stringify(i1.console);
  const networkLog = JSON.stringify(i1.network);
  expect(consoleLog).toContain('undefinedFn');
  expect(consoleLog).toContain('Login failed with');
  expect(networkLog).toContain('/api/login');
  expect(networkLog).toContain('500');
  expect(networkLog).not.toContain('abc123'); // query values are stripped

  // privacy: typed values never leave the page
  const everything = names.filter((n) => /\.(json|md|pdf)$/.test(n)).map((n) => strFromU8(zip[n]!, true)).join('\n');
  expect(everything).not.toContain('super-secret-pw');
  expect(everything).not.toContain('ada@acme.test');

  // trail recorded the click + navigation
  const trail = doc.issues.flatMap((i: { trail: unknown[] }) => i.trail);
  expect(trail.some((t: { type: string; text?: string }) => t.type === 'click' && t.text === 'Sign in')).toBe(true);
  expect(doc.session.pages.some((u: string) => u.includes('/dashboard'))).toBe(true);

  // the session is in the library as exported
  const lib = await ctx.newPage();
  await lib.goto(`chrome-extension://${extId}/library.html`);
  await expect(lib.locator('.lib-row')).toHaveCount(1);
  await expect(lib.locator('.lib-row')).toContainText('Exported');
  await expect(lib.locator('.lib-row h3')).toContainText('acme-login-review');

  // save a few screenshots for humans
  await review.screenshot({ path: path.join(downloadDir, 'review.png'), fullPage: false });
  await lib.screenshot({ path: path.join(downloadDir, 'library.png') });
  console.log('artifacts:', downloadDir, file);
});
