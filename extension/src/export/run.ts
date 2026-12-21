import { browser } from 'wxt/browser';
import { getBlob, getSession, listIssues, updateSession } from '../core/db';
import { slugify } from '../core/util';
import { buildExportFiles, zipFiles } from './build';
import { jpegInfo, type PdfImage } from './pdf';

export function safeZipName(name: string) {
  return slugify(name.replace(/\.zip$/i, ''), 80) || 'scoutissues-review';
}

/** Build the zip for a stored session (runs on extension pages). */
export async function buildSessionZip(sessionId: string, zipName: string) {
  const session = await getSession(sessionId);
  if (!session) throw new Error('Review not found');
  const issues = await listIssues(sessionId);
  const { files, doc } = await buildExportFiles({
    session,
    issues,
    pdfImage,
    generatorVersion: browser.runtime.getManifest().version,
    getBlob: async (id) => {
      const b = await getBlob(id);
      return b ? { bytes: new Uint8Array(await b.arrayBuffer()), mime: b.type } : undefined;
    },
  });
  const root = safeZipName(zipName);
  const bytes = zipFiles(files, root);
  return { blob: new Blob([bytes as BlobPart], { type: 'application/zip' }), filename: `${root}.zip`, doc };
}

/** Downscale + convert an image to JPEG for human.pdf (needs OffscreenCanvas). */
async function pdfImage(bytes: Uint8Array, mime: string, maxWidth: number): Promise<PdfImage | undefined> {
  const bmp = await createImageBitmap(new Blob([bytes as BlobPart], { type: mime }));
  try {
    const k = Math.min(1, maxWidth / bmp.width);
    if (k === 1 && /jpe?g/i.test(mime)) {
      const info = jpegInfo(bytes);
      if (info) return { bytes, ...info };
    }
    const c = new OffscreenCanvas(Math.max(1, Math.round(bmp.width * k)), Math.max(1, Math.round(bmp.height * k)));
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    const out = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.85 })).arrayBuffer());
    return { bytes: out, width: c.width, height: c.height, components: 3 };
  } finally {
    bmp.close();
  }
}

/** Build + save to Downloads + mark as saved in the Library. */
export async function exportSession(sessionId: string, zipName: string) {
  const { blob, filename } = await buildSessionZip(sessionId, zipName);
  const url = URL.createObjectURL(blob);
  try {
    const downloadId = await browser.downloads.download({ url, filename, saveAs: false, conflictAction: 'uniquify' });
    await updateSession(sessionId, {
      status: 'saved',
      savedAt: new Date().toISOString(),
      name: zipName.replace(/\.zip$/i, ''),
      downloadId,
      lastExportBytes: blob.size,
    });
    return { downloadId, filename, size: blob.size, blob };
  } finally {
    // give the download manager time to read the blob
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}

export async function shareSessionZip(sessionId: string, zipName: string) {
  const { blob, filename } = await buildSessionZip(sessionId, zipName);
  const file = new File([blob], filename, { type: 'application/zip' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    await nav.share({ files: [file], title: zipName, text: 'Website review feedback (ScoutIssues)' });
    return true;
  }
  return false;
}
