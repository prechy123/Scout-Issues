import { browser } from 'wxt/browser';
import { getBlob, getSession, listEvents, listIssues, updateSession } from '../core/db';
import type { ConsoleEntry, NetworkEntry, TrailEntry } from '../core/types';
import { slugify } from '../core/util';
import { buildExportFiles, zipFiles } from './build';

export function safeZipName(name: string) {
  return slugify(name.replace(/\.zip$/i, ''), 80) || 'scoutissues-review';
}

/** Build the zip for a stored session (runs on extension pages). */
export async function buildSessionZip(sessionId: string, zipName: string) {
  const session = await getSession(sessionId);
  if (!session) throw new Error('Review not found');
  const [issues, events] = await Promise.all([listIssues(sessionId), listEvents(sessionId)]);
  const { files, doc } = await buildExportFiles({
    session,
    issues,
    console: events.filter((e) => e.kind === 'console').map((e) => e.data as ConsoleEntry),
    network: events.filter((e) => e.kind === 'network').map((e) => e.data as NetworkEntry),
    trail: events.filter((e) => e.kind === 'trail').map((e) => e.data as TrailEntry),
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
