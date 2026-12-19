import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { ConsoleEntry, Issue, NetworkEntry, Session, TrailEntry } from './types';

export type EventRecord =
  | { id?: number; sessionId: string; kind: 'console'; t: number; data: ConsoleEntry }
  | { id?: number; sessionId: string; kind: 'network'; t: number; data: NetworkEntry }
  | { id?: number; sessionId: string; kind: 'trail'; t: number; data: TrailEntry };

interface ScoutDB extends DBSchema {
  sessions: { key: string; value: Session; indexes: { by_started: string } };
  issues: { key: string; value: Issue; indexes: { by_session: string } };
  blobs: { key: string; value: { id: string; sessionId: string; blob: Blob } ; indexes: { by_session: string } };
  events: { key: number; value: EventRecord; indexes: { by_session: string } };
}

let dbPromise: Promise<IDBPDatabase<ScoutDB>> | null = null;

export function db() {
  dbPromise ??= openDB<ScoutDB>('scoutissues', 1, {
    upgrade(d) {
      d.createObjectStore('sessions', { keyPath: 'id' }).createIndex('by_started', 'startedAt');
      d.createObjectStore('issues', { keyPath: 'id' }).createIndex('by_session', 'sessionId');
      d.createObjectStore('blobs', { keyPath: 'id' }).createIndex('by_session', 'sessionId');
      d.createObjectStore('events', { keyPath: 'id', autoIncrement: true }).createIndex('by_session', 'sessionId');
    },
  });
  return dbPromise;
}

export const uid = (prefix = '') =>
  prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// ---------- sessions ----------
export async function putSession(s: Session) {
  await (await db()).put('sessions', s);
  return s;
}
export async function getSession(id: string) {
  return (await db()).get('sessions', id);
}
export async function listSessions() {
  const all = await (await db()).getAll('sessions');
  return all.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}
export async function updateSession(id: string, patch: Partial<Session>) {
  const s = await getSession(id);
  if (!s) throw new Error(`Session ${id} not found`);
  return putSession({ ...s, ...patch });
}

export async function deleteSession(id: string) {
  const d = await db();
  const tx = d.transaction(['sessions', 'issues', 'blobs', 'events'], 'readwrite');
  await tx.objectStore('sessions').delete(id);
  for (const store of ['issues', 'blobs', 'events'] as const) {
    const idx = tx.objectStore(store).index('by_session');
    let cursor = await idx.openKeyCursor(IDBKeyRange.only(id));
    while (cursor) {
      await tx.objectStore(store).delete(cursor.primaryKey as never);
      cursor = await cursor.continue();
    }
  }
  await tx.done;
}

// ---------- issues ----------
export async function putIssue(i: Issue) {
  await (await db()).put('issues', i);
  return i;
}
export async function getIssue(id: string) {
  return (await db()).get('issues', id);
}
export async function listIssues(sessionId: string) {
  const all = await (await db()).getAllFromIndex('issues', 'by_session', sessionId);
  return all.sort((a, b) => a.number - b.number);
}
export async function deleteIssue(id: string) {
  const d = await db();
  const issue = await d.get('issues', id);
  if (!issue) return;
  const blobIds = [
    issue.assets.full,
    issue.assets.annotated,
    issue.assets.crop,
    issue.assets.voice,
    issue.clip?.videoBlobId,
    ...(issue.clip?.frameBlobIds ?? []),
  ].filter(Boolean) as string[];
  const tx = d.transaction(['issues', 'blobs'], 'readwrite');
  await tx.objectStore('issues').delete(id);
  for (const b of blobIds) await tx.objectStore('blobs').delete(b);
  await tx.done;
}

// ---------- blobs ----------
export async function putBlob(sessionId: string, blob: Blob, id = uid('b_')) {
  await (await db()).put('blobs', { id, sessionId, blob });
  return id;
}
export async function getBlob(id: string) {
  return (await (await db()).get('blobs', id))?.blob;
}
export async function deleteBlob(id: string) {
  await (await db()).delete('blobs', id);
}
export async function sessionBytes(sessionId: string) {
  const all = await (await db()).getAllFromIndex('blobs', 'by_session', sessionId);
  return all.reduce((n, b) => n + b.blob.size, 0);
}

// ---------- events (console / network / trail) ----------
export async function addEvents(records: EventRecord[]) {
  if (!records.length) return;
  const tx = (await db()).transaction('events', 'readwrite');
  for (const r of records) void tx.store.add(r);
  await tx.done;
}
export async function listEvents(sessionId: string) {
  const all = await (await db()).getAllFromIndex('events', 'by_session', sessionId);
  return all.sort((a, b) => a.t - b.t);
}
