import { browser } from 'wxt/browser';
import type {
  ClipInfo,
  ConsoleEntry,
  EnvInfo,
  Issue,
  IssueDraft,
  NetworkEntry,
  Session,
  Settings,
  TrailEntry,
} from './types';

/** Lightweight summary used by the dock's issue drawer. */
export interface IssueSummary {
  id: string;
  number: number;
  type: Issue['type'];
  priority: Issue['priority'];
  description: string;
  path: string;
  url: string;
  thumb?: string;
  hasClip: boolean;
  hasVoice: boolean;
}

export type RecState =
  | { state: 'idle' }
  | { state: 'arming'; tabId: number; mode: 'offscreen' | 'window' }
  | { state: 'recording'; tabId: number; mode: 'offscreen' | 'window'; startedAt: number };

export interface ClipDraft {
  clip: ClipInfo;
  thumbs: string[]; // small data URLs of keyframes (for the composer strip)
  lastFrame?: string; // data URL of the last keyframe (full res) used as the issue screenshot
}

export interface TabState {
  tabId?: number;
  active: boolean;
  session?: Session;
  /** The active review, even when this tab is not part of it. */
  current?: Session;
  issueCount: number;
  rec: RecState;
  settings: Settings;
}

/** Messages the content script / pages send to the background. */
export interface BgRequests {
  'tab:state': { req: { tabId?: number } | void; res: TabState };
  'session:start': { req: { tabId: number; url: string; reviewer: string; name?: string }; res: Session };
  'session:addTab': { req: { tabId: number }; res: boolean };
  'session:finish': { req: void; res: { sessionId: string } };
  'session:resume': { req: { sessionId: string; tabId?: number }; res: boolean };
  'session:env': { req: EnvInfo; res: void };
  'capture:visible': { req: { format?: 'png' | 'jpeg'; quality?: number }; res: string };
  'issue:save': { req: IssueDraft; res: IssueSummary };
  'issue:list': { req: void; res: IssueSummary[] };
  'issue:delete': { req: { id: string }; res: void };
  'events:push': {
    req: { console?: ConsoleEntry[]; network?: NetworkEntry[]; trail?: TrailEntry[] };
    res: void;
  };
  'rec:start': { req: void; res: RecState };
  'rec:stop': { req: void; res: void };
  'rec:cancel': { req: void; res: void };
  'rec:recorderReady': { req: void; res: void };
  'rec:started': { req: { mode: 'offscreen' | 'window' }; res: void };
  'rec:finished': {
    req: { videoBlobId: string; mime: string; durationMs: number; hasMic: boolean } | { error: string };
    res: void;
  };
  'open:review': { req: { sessionId: string }; res: void };
  'open:library': { req: void; res: void };
  'open:onboarding': { req: void; res: void };
}

/** Messages the background sends to a tab's content script. */
export interface TabEvents {
  'state:changed': TabState;
  'rec:done': ClipDraft;
  'rec:error': { error: string };
  'command:mark': void;
  'command:record': void;
}

/** Messages addressed to the offscreen document / recorder window. */
export interface RecorderEvents {
  'recorder:start': { streamId: string; withMic: boolean; sessionId: string };
  'recorder:stop': { sessionId: string };
  'recorder:cancel': void;
}

type Envelope<K, P> = { type: K; payload: P; target?: 'bg' | 'recorder' };

export async function sendBg<K extends keyof BgRequests>(
  type: K,
  ...payload: [BgRequests[K]['req']] extends [void] ? [] : void extends BgRequests[K]['req'] ? [BgRequests[K]['req']?] : [BgRequests[K]['req']]
): Promise<BgRequests[K]['res']> {
  const res = await browser.runtime.sendMessage({ type, payload: payload[0], target: 'bg' });
  if (res && typeof res === 'object' && '__error' in res) throw new Error(String(res.__error));
  return res as BgRequests[K]['res'];
}

export function sendTab<K extends keyof TabEvents>(tabId: number, type: K, payload?: TabEvents[K]) {
  return browser.tabs.sendMessage(tabId, { type, payload }).catch(() => undefined);
}

export function sendRecorder<K extends keyof RecorderEvents>(type: K, payload?: RecorderEvents[K]) {
  return browser.runtime.sendMessage({ type, payload, target: 'recorder' });
}

export type { Envelope };
