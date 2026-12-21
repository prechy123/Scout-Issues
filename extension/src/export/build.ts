import { strToU8, zipSync, type Zippable } from 'fflate';
import { SCHEMA_VERSION, type Issue, type Session } from '../core/types';
import { pad, slugify, truncate } from '../core/util';
import { humanPdf, type PdfImages } from './human';
import { jpegInfo, type PdfImage } from './pdf';
import { promptMarkdown } from './templates';

export interface ExportInput {
  session: Session;
  issues: Issue[];
  /** Resolve a stored blob id to bytes + mime. */
  getBlob: (id: string) => Promise<{ bytes: Uint8Array; mime: string } | undefined>;
  /** Turn an image into a (downscaled) JPEG for human.pdf. Defaults to passing JPEGs through as-is. */
  pdfImage?: (bytes: Uint8Array, mime: string, maxWidth: number) => Promise<PdfImage | undefined>;
  generatorVersion: string;
}

export interface ExportedAssets {
  /** The screen with the reviewer's marks (or the plain screen when nothing was drawn). */
  screenshot?: string;
  crop?: string;
  voice?: string;
  clip?: string;
  frames?: string[];
}

export type ExportedIssue = Omit<Issue, 'assets' | 'thumb' | 'sessionId' | 'clip'> & {
  title: string;
  folder: string;
  assets: ExportedAssets;
  clip?: Omit<NonNullable<Issue['clip']>, 'videoBlobId' | 'frameBlobIds'>;
};

export interface ExportDoc {
  schemaVersion: number;
  generator: { name: string; version: string; url: string };
  session: {
    name: string;
    reviewer: string;
    site: string;
    startUrl: string;
    startedAt: string;
    endedAt?: string;
    issueCount: number;
    pages: string[];
    env?: Session['env'];
  };
  issues: ExportedIssue[];
}

export function extFor(mime: string): string {
  const m = mime.split(';')[0]!.trim();
  return (
    {
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'image/webp': 'webp',
      'audio/webm': 'webm',
      'audio/ogg': 'ogg',
      'audio/mp4': 'm4a',
      'audio/mpeg': 'mp3',
      'video/webm': 'webm',
      'video/mp4': 'mp4',
    } as Record<string, string>
  )[m] ?? 'bin';
}

export function issueTitle(i: Pick<Issue, 'type' | 'description' | 'elements'>): string {
  const verb = { add: 'Add', change: 'Change', remove: 'Remove', bug: 'Fix' }[i.type];
  const first = i.description.split(/[.\n!?]/)[0]?.trim();
  if (first) return truncate(first, 80);
  const voiceOnly = !i.description.trim();
  const el = i.elements[0];
  const target = el ? (el.text ? `"${truncate(el.text, 30)}" ${el.tag}` : el.tag) : 'on page';
  return `${verb} ${target}${voiceOnly ? ' (voice note)' : ''}`;
}

export function issueFolder(i: Pick<Issue, 'number' | 'type' | 'description' | 'elements'>): string {
  return `issues/${pad(i.number)}-${slugify(`${i.type} ${issueTitle(i)}`, 40)}`;
}

/** Build all files that go into the zip. Pure apart from `getBlob`. */
export async function buildExportFiles(input: ExportInput): Promise<{ files: Record<string, Uint8Array>; doc: ExportDoc }> {
  const { session, issues } = input;
  const files: Record<string, Uint8Array> = {};
  const exported: ExportedIssue[] = [];
  const mimes = new Map<string, string>();

  for (const issue of issues) {
    const folder = issueFolder(issue);
    const assets: ExportedAssets = {};
    const put = async (blobId: string | undefined, base: string) => {
      if (!blobId) return undefined;
      const b = await input.getBlob(blobId);
      if (!b) return undefined;
      const path = `${folder}/${base}.${extFor(b.mime)}`;
      files[path] = b.bytes;
      mimes.set(path, b.mime);
      return path;
    };
    assets.screenshot = await put(issue.assets.annotated ?? issue.assets.full, 'screenshot');
    assets.crop = await put(issue.assets.crop, 'crop');
    if (issue.descriptionSource !== 'typed') assets.voice = await put(issue.assets.voice, 'voice');
    if (issue.clip) {
      assets.clip = await put(issue.clip.videoBlobId, 'clip');
      const frames: string[] = [];
      for (const [n, id] of issue.clip.frameBlobIds.entries()) {
        const p = await put(id, `frames/${pad(n + 1, 4)}`);
        if (p) frames.push(p);
      }
      if (frames.length) assets.frames = frames;
    }
    for (const k of Object.keys(assets) as (keyof ExportedAssets)[]) if (assets[k] === undefined) delete assets[k];

    const { assets: _a, thumb: _t, sessionId: _s, clip, ...rest } = issue;
    exported.push({
      ...rest,
      title: issueTitle(issue),
      folder,
      assets,
      ...(clip ? { clip: { mime: clip.mime, durationMs: clip.durationMs, markers: clip.markers, hasMic: clip.hasMic } } : {}),
    });
  }

  const doc: ExportDoc = {
    schemaVersion: SCHEMA_VERSION,
    generator: { name: 'ScoutIssues', version: input.generatorVersion, url: 'https://github.com/prechy123/Scout-Issues' },
    session: {
      name: session.name,
      reviewer: session.reviewer,
      site: session.host,
      startUrl: session.startUrl,
      startedAt: session.startedAt,
      endedAt: session.endedAt,
      issueCount: exported.length,
      pages: session.pages,
      env: session.env,
    },
    issues: exported,
  };

  // images for human.pdf
  const toPdf = input.pdfImage ?? passThroughJpeg;
  const images: PdfImages = new Map();
  const want = (path: string | undefined, maxWidth: number) => (path ? [[path, maxWidth] as const] : []);
  for (const i of exported) {
    for (const [path, maxWidth] of [...want(i.assets.screenshot, 1600), ...want(i.assets.crop, 1200), ...(i.assets.frames ?? []).slice(0, 4).flatMap((f) => want(f, 640))]) {
      try {
        const img = await toPdf(files[path]!, mimes.get(path)!, maxWidth);
        if (img) images.set(path, img);
      } catch {
        // an unreadable image is left out of the PDF; it is still in the zip
      }
    }
  }

  files['human.pdf'] = humanPdf(doc, images);
  files['PROMPT.md'] = strToU8(promptMarkdown(doc));
  files['issues.json'] = strToU8(JSON.stringify(doc, null, 2));
  return { files, doc };
}

async function passThroughJpeg(bytes: Uint8Array, mime: string): Promise<PdfImage | undefined> {
  if (!/jpe?g/i.test(mime)) return undefined;
  const info = jpegInfo(bytes);
  return info ? { bytes, ...info } : undefined;
}

const STORED = /\.(png|jpe?g|webp|webm|mp4|ogg|m4a|mp3|pdf)$/i;

export function zipFiles(files: Record<string, Uint8Array>, root: string): Uint8Array {
  const tree: Zippable = {};
  for (const [path, bytes] of Object.entries(files)) {
    tree[`${root}/${path}`] = [bytes, { level: STORED.test(path) ? 0 : 6 }];
  }
  return zipSync(tree);
}
