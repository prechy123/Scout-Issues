import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { buildExportFiles, extFor, issueFolder, zipFiles } from './build';
import type { Issue, Session } from '../core/types';

const env = {
  browser: { name: 'Chrome', version: '146' },
  os: { name: 'macOS', version: '15' },
  platform: 'macOS',
  userAgent: 'UA',
  deviceType: 'desktop' as const,
  touch: false,
  language: 'en',
  languages: ['en'],
  timezone: 'UTC',
  colorScheme: 'light' as const,
  reducedMotion: false,
  screen: { width: 1440, height: 900, availWidth: 1440, availHeight: 875, colorDepth: 24 },
  devicePixelRatio: 2,
  cookiesEnabled: true,
  online: true,
};

const session: Session = {
  id: 's1',
  name: 'acme review',
  reviewer: 'Ada',
  status: 'review',
  startUrl: 'https://acme.test/login',
  host: 'acme.test',
  startedAt: '2026-12-19T10:00:00.000Z',
  issueCount: 2,
  pages: ['https://acme.test/login'],
  extensionVersion: '0.1.0',
  env,
};

const base = (n: number, patch: Partial<Issue>): Issue => ({
  id: `i${n}`,
  sessionId: 's1',
  number: n,
  type: 'change',
  priority: 'high',
  description: 'Make the Sign in button full width. Use brand red.',
  descriptionSource: 'typed',
  page: {
    url: 'https://acme.test/login',
    origin: 'https://acme.test',
    path: '/login',
    title: 'Login',
    viewport: { width: 1440, height: 800 },
    scroll: { x: 0, y: 120 },
    document: { width: 1440, height: 2000 },
    devicePixelRatio: 2,
    zoomEstimate: 1,
    referrer: '',
    capturedAt: '2026-12-19T10:01:00.000Z',
  },
  env,
  elements: [
    {
      selector: 'form.login > button',
      xpath: '/html/body/form/button[1]',
      tag: 'button',
      classes: ['btn'],
      text: 'Sign in',
      rect: { x: 10, y: 10, width: 120, height: 40 },
      documentRect: { x: 10, y: 130, width: 120, height: 40 },
      styles: {},
      outerHTML: '<button class="btn">Sign in</button>',
      path: 'form.login > button.btn',
    },
  ],
  annotation: { shapes: [], bbox: null },
  assets: { full: 'b_full', annotated: 'b_ann', crop: 'b_crop' },
  console: [{ t: 1, level: 'error', message: 'TypeError: x is undefined', url: 'https://acme.test/login' }],
  network: [],
  trail: [{ t: 1, type: 'click', url: 'https://acme.test/login', selector: 'button', text: 'Sign in' }],
  createdAt: '2026-12-19T10:01:00.000Z',
  updatedAt: '2026-12-19T10:01:00.000Z',
  ...patch,
});

const blobs: Record<string, { bytes: Uint8Array; mime: string }> = {
  b_full: { bytes: new Uint8Array([1, 2, 3]), mime: 'image/jpeg' },
  b_ann: { bytes: new Uint8Array([4]), mime: 'image/png' },
  b_crop: { bytes: new Uint8Array([5]), mime: 'image/png' },
  b_voice: { bytes: new Uint8Array([6]), mime: 'audio/webm;codecs=opus' },
  b_vid: { bytes: new Uint8Array([7]), mime: 'video/webm' },
  b_f1: { bytes: new Uint8Array([8]), mime: 'image/jpeg' },
};

describe('zip export', () => {
  it('maps mimes to extensions', () => {
    expect(extFor('audio/webm;codecs=opus')).toBe('webm');
    expect(extFor('image/jpeg')).toBe('jpg');
    expect(extFor('weird/type')).toBe('bin');
  });

  it('names issue folders', () => {
    expect(issueFolder(base(1, {}))).toBe('issues/001-change-make-the-sign-in-button-full');
  });

  it('builds a complete, AI-readable bundle', async () => {
    const issues = [
      base(1, {}),
      base(2, {
        type: 'bug',
        description: 'login spins forever',
        descriptionSource: 'transcript',
        transcript: 'login spins forever',
        assets: { full: 'b_full', voice: 'b_voice', voiceMime: 'audio/webm' },
        clip: { videoBlobId: 'b_vid', mime: 'video/webm', durationMs: 9000, frameBlobIds: ['b_f1'], markers: [{ at: 1200, label: 'Clicked “Sign in”', type: 'click', url: 'https://acme.test/login' }], hasMic: true },
      }),
      base(3, { description: 'drop me', descriptionSource: 'typed', assets: { voice: 'b_voice' } }),
    ];
    const { files, doc } = await buildExportFiles({
      session,
      issues,
      console: [],
      network: [],
      trail: [],
      generatorVersion: '0.1.0',
      getBlob: async (id) => blobs[id],
    });

    for (const f of ['README.md', 'PROMPT.md', 'issues.md', 'issues.json', 'report.html', 'session.json', 'logs/console.json', 'logs/network.json', 'schema/issues.schema.json']) {
      expect(files[f], f).toBeDefined();
    }
    const i1 = doc.issues[0]!;
    expect(i1.assets).toEqual({
      full: `${i1.folder}/full.jpg`,
      annotated: `${i1.folder}/annotated.png`,
      crop: `${i1.folder}/crop.png`,
    });
    const i2 = doc.issues[1]!;
    expect(i2.assets.voice).toBe(`${i2.folder}/voice.webm`);
    expect(i2.assets.clip).toBe(`${i2.folder}/clip.webm`);
    expect(i2.assets.frames).toEqual([`${i2.folder}/frames/0001.jpg`]);
    expect(i2.clip).toMatchObject({ durationMs: 9000, hasMic: true });
    expect(i2.clip).not.toHaveProperty('videoBlobId');
    // typed descriptions never ship a voice file (edited transcript rule)
    expect(doc.issues[2]!.assets.voice).toBeUndefined();

    const json = JSON.parse(strFromU8(files['issues.json']!));
    expect(json.schemaVersion).toBe(1);
    expect(json.issues).toHaveLength(3);
    expect(json.issues[0]).not.toHaveProperty('sessionId');
    expect(json.issues[0]).not.toHaveProperty('thumb');

    const md = strFromU8(files['issues.md']!);
    expect(md).toContain('## #1 · Make the Sign in button full width');
    expect(md).toContain('form.login > button');
    expect(md).toContain('TypeError: x is undefined');
    expect(strFromU8(files['PROMPT.md']!)).toContain('issues.json');

    // every referenced asset exists in the bundle
    for (const i of doc.issues) for (const p of [i.assets.full, i.assets.annotated, i.assets.crop, i.assets.voice, i.assets.clip, ...(i.assets.frames ?? [])].filter(Boolean)) expect(files[p!], p).toBeDefined();

    const zipped = unzipSync(zipFiles(files, 'acme-review'));
    expect(Object.keys(zipped)).toContain('acme-review/issues.json');
    expect(Object.keys(zipped)).toContain(`acme-review/${i2.folder}/clip.webm`);
  });
});
