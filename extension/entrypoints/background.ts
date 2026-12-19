import { browser, type Browser } from 'wxt/browser';
import {
  addEvents,
  getSession,
  listEvents,
  listIssues,
  putBlob,
  putIssue,
  putSession,
  uid,
  updateSession,
  deleteIssue,
  getBlob,
  type EventRecord,
} from '@/src/core/db';
import {
  sendRecorder,
  sendTab,
  type BgRequests,
  type ClipDraft,
  type IssueSummary,
  type RecState,
  type TabState,
} from '@/src/core/messages';
import { getRuntime, updateRuntime } from '@/src/core/runtime';
import { getSettings } from '@/src/core/settings';
import type { Issue, Session, TrailEntry } from '@/src/core/types';
import { blobToDataUrl, dataUrlToBlob } from '@/src/core/util';

const IS_FIREFOX = import.meta.env.FIREFOX;
const LOOKBACK_MS = 30_000;
const FRAME_MIN_GAP = 650;

export default defineBackground(() => {
  // ---------------------------------------------------------------- helpers
  const version = browser.runtime.getManifest().version;

  async function tabState(tabId?: number): Promise<TabState> {
    const rt = await getRuntime();
    const settings = await getSettings();
    const active = Boolean(rt.activeSessionId && tabId !== undefined && rt.tabs.includes(tabId));
    const session = rt.activeSessionId ? await getSession(rt.activeSessionId) : undefined;
    return {
      tabId,
      active,
      session: active ? session : undefined,
      current: session,
      issueCount: session?.issueCount ?? 0,
      rec: rt.rec,
      settings,
    };
  }

  async function broadcast() {
    const rt = await getRuntime();
    for (const t of rt.tabs) void sendTab(t, 'state:changed', await tabState(t));
  }

  async function activeSession(): Promise<Session> {
    const rt = await getRuntime();
    if (!rt.activeSessionId) throw new Error('No active review session');
    const s = await getSession(rt.activeSessionId);
    if (!s) throw new Error('Session missing');
    return s;
  }

  function summary(i: Issue): IssueSummary {
    return {
      id: i.id,
      number: i.number,
      type: i.type,
      priority: i.priority,
      description: i.description,
      path: i.page.path,
      url: i.page.url,
      thumb: i.thumb,
      hasClip: Boolean(i.clip),
      hasVoice: Boolean(i.assets.voice),
    };
  }

  async function renumber(sessionId: string) {
    const issues = await listIssues(sessionId);
    for (const [idx, i] of issues.entries()) {
      if (i.number !== idx + 1) await putIssue({ ...i, number: idx + 1 });
    }
    await updateSession(sessionId, { issueCount: issues.length });
  }

  async function makeThumb(blob: Blob, maxW = 200): Promise<string> {
    try {
      const bmp = await createImageBitmap(blob);
      const k = Math.min(1, maxW / bmp.width);
      const c = new OffscreenCanvas(Math.round(bmp.width * k), Math.round(bmp.height * k));
      c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
      return blobToDataUrl(await c.convertToBlob({ type: 'image/jpeg', quality: 0.75 }));
    } catch {
      return '';
    }
  }

  async function captureTab(tabId: number, format: 'png' | 'jpeg' = 'png', quality = 92) {
    let tab = await browser.tabs.get(tabId);
    // captureVisibleTab grabs the window's *active* tab — make sure that's the reviewed one
    if (!tab.active) {
      tab = await browser.tabs.update(tabId, { active: true }) ?? tab;
      await new Promise((r) => setTimeout(r, 120));
    }
    return browser.tabs.captureVisibleTab(tab.windowId, { format, quality });
  }

  // ---------------------------------------------------------------- session
  async function startSession(req: BgRequests['session:start']['req']): Promise<Session> {
    const rt = await getRuntime();
    if (rt.activeSessionId) {
      const existing = await getSession(rt.activeSessionId);
      if (existing?.status === 'active') {
        await updateRuntime((s) => {
          if (!s.tabs.includes(req.tabId)) s.tabs.push(req.tabId);
        });
        await broadcast();
        return existing;
      }
    }
    const u = new URL(req.url);
    const now = new Date();
    const session: Session = {
      id: uid('s_'),
      name: req.name?.trim() || `${u.hostname.replace(/^www\./, '')} review`,
      reviewer: req.reviewer,
      status: 'active',
      startUrl: req.url,
      host: u.hostname,
      startedAt: now.toISOString(),
      issueCount: 0,
      pages: [req.url],
      extensionVersion: version,
    };
    await putSession(session);
    await updateRuntime((s) => {
      s.activeSessionId = session.id;
      s.tabs = [req.tabId];
      s.rec = { state: 'idle' };
    });
    await ensureContentScript(req.tabId);
    await broadcast();
    return session;
  }

  /** Content scripts only auto-inject on page load, so inject into tabs that were open before install. */
  async function ensureContentScript(tabId: number) {
    const alive = await browser.tabs.sendMessage(tabId, { type: 'ping' }).catch(() => null);
    if (alive) return;
    try {
      await browser.scripting.executeScript({ target: { tabId }, files: ['/content-scripts/content.js'] as never });
      await browser.scripting.executeScript({ target: { tabId }, files: ['/content-scripts/page-probe.js'] as never, world: 'MAIN' });
    } catch (e) {
      console.warn('[ScoutIssues] could not inject into tab', tabId, e);
    }
  }

  async function finishSession(): Promise<{ sessionId: string }> {
    const rt = await getRuntime();
    if (!rt.activeSessionId) throw new Error('No active session');
    if (rt.rec.state !== 'idle') await cancelRecording();
    const sessionId = rt.activeSessionId;
    await updateSession(sessionId, { status: 'review', endedAt: new Date().toISOString() });
    const tabs = rt.tabs;
    await updateRuntime((s) => {
      s.activeSessionId = null;
      s.tabs = [];
    });
    for (const t of tabs) void sendTab(t, 'state:changed', await tabState(t));
    await openReview(sessionId);
    return { sessionId };
  }

  async function resumeSession(sessionId: string, tabId?: number) {
    const rt = await getRuntime();
    if (rt.activeSessionId && rt.activeSessionId !== sessionId) throw new Error('Another review is already in progress. Finish it first.');
    const s = await getSession(sessionId);
    if (!s) throw new Error('Session not found');
    await updateSession(sessionId, { status: 'active', endedAt: undefined });
    let targetTab = tabId;
    if (targetTab === undefined) {
      const tab = await browser.tabs.create({ url: s.pages[s.pages.length - 1] ?? s.startUrl, active: true });
      targetTab = tab.id!;
    }
    await updateRuntime((r) => {
      r.activeSessionId = sessionId;
      r.tabs = [targetTab!];
    });
    await broadcast();
    return true;
  }

  async function openReview(sessionId: string) {
    await browser.tabs.create({ url: browser.runtime.getURL(`/review.html?session=${sessionId}`) });
  }

  // ---------------------------------------------------------------- issues
  async function saveIssue(draft: BgRequests['issue:save']['req']): Promise<IssueSummary> {
    const session = await activeSession();
    const sid = session.id;
    const toBlob = async (d?: string) => (d ? putBlob(sid, dataUrlToBlob(d)) : undefined);
    const [full, annotated, crop] = await Promise.all([
      toBlob(draft.images.full),
      toBlob(draft.images.annotated),
      toBlob(draft.images.crop),
    ]);
    const voice = draft.audio ? await putBlob(sid, dataUrlToBlob(draft.audio.dataUrl)) : undefined;

    const since = Date.now() - LOOKBACK_MS;
    const events = await listEvents(sid);
    const consoleEntries = events.filter((e) => e.kind === 'console' && e.t >= since).map((e) => e.data).slice(-50);
    const network = events.filter((e) => e.kind === 'network' && e.t >= since).map((e) => e.data).slice(-30);
    const trail = events.filter((e) => e.kind === 'trail').map((e) => e.data).slice(-15);

    const existing = await listIssues(sid);
    const now = new Date().toISOString();
    const issue: Issue = {
      id: uid('i_'),
      sessionId: sid,
      number: existing.length + 1,
      type: draft.type,
      priority: draft.priority,
      description: draft.description,
      descriptionSource: draft.descriptionSource,
      transcript: draft.transcript,
      page: draft.page,
      env: draft.env,
      elements: draft.elements,
      annotation: draft.annotation,
      assets: { full, annotated, crop, voice, voiceMime: draft.audio?.mime },
      clip: draft.clip,
      thumb: draft.thumb,
      console: consoleEntries as Issue['console'],
      network: network as Issue['network'],
      trail: trail as Issue['trail'],
      createdAt: now,
      updatedAt: now,
    };
    await putIssue(issue);
    await updateSession(sid, { issueCount: existing.length + 1, env: session.env ?? draft.env });
    await broadcast();
    return summary(issue);
  }

  // ---------------------------------------------------------------- events
  // tabs.onUpdated and the content script's SPA watcher can both report the same navigation
  const lastNav = new Map<number, { url: string; t: number }>();
  function dedupeNav(tabId: number, trail?: TrailEntry[]) {
    return trail?.filter((e) => {
      if (e.type !== 'nav') return true;
      const prev = lastNav.get(tabId);
      lastNav.set(tabId, { url: e.url, t: e.t });
      return !(prev && prev.url === e.url && Math.abs(e.t - prev.t) < 3000);
    });
  }

  async function pushEvents(tabId: number | undefined, req: BgRequests['events:push']['req']) {
    const rt = await getRuntime();
    if (!rt.activeSessionId || tabId === undefined || !rt.tabs.includes(tabId)) return;
    req = { ...req, trail: dedupeNav(tabId, req.trail) };
    const sessionId = rt.activeSessionId;
    const records: EventRecord[] = [
      ...(req.console ?? []).map((data) => ({ sessionId, kind: 'console' as const, t: data.t, data })),
      ...(req.network ?? []).map((data) => ({ sessionId, kind: 'network' as const, t: data.t, data })),
      ...(req.trail ?? []).map((data) => ({ sessionId, kind: 'trail' as const, t: data.t, data })),
    ];
    await addEvents(records);
    if (req.trail?.length && rt.rec.state === 'recording' && rt.rec.tabId === tabId) {
      for (const t of req.trail) await addMarker(t);
    }
  }

  // ---------------------------------------------------------------- recording
  let lastFrameAt = 0;
  let frameTimer: ReturnType<typeof setTimeout> | null = null;

  function prettyPath(url: string) {
    try {
      return decodeURIComponent(new URL(url).pathname);
    } catch {
      return url;
    }
  }

  function markerLabel(t: TrailEntry) {
    switch (t.type) {
      case 'nav':
        return `Navigated to ${prettyPath(t.url)}`;
      case 'click':
        return `Clicked ${t.text ? `“${t.text.slice(0, 40)}”` : t.selector ?? 'element'}`;
      case 'submit':
        return `Submitted form ${t.selector ?? ''}`.trim();
      case 'input':
        return `Typed in ${t.selector ?? 'a field'}`;
      default:
        return `${t.type} ${t.selector ?? ''}`.trim();
    }
  }

  async function addMarker(t: TrailEntry) {
    const rt = await getRuntime();
    if (rt.rec.state !== 'recording') return;
    const at = Math.max(0, t.t - rt.rec.startedAt);
    await updateRuntime((s) => {
      s.markers.push({ at, label: markerLabel(t), type: t.type, url: t.url });
    });
    scheduleFrame(rt.rec.tabId);
  }

  function scheduleFrame(tabId: number, delay = 350) {
    if (frameTimer) return;
    const wait = Math.max(delay, FRAME_MIN_GAP - (Date.now() - lastFrameAt));
    frameTimer = setTimeout(async () => {
      frameTimer = null;
      lastFrameAt = Date.now();
      const rt = await getRuntime();
      if (rt.rec.state !== 'recording' || !rt.recSessionId) return;
      try {
        const dataUrl = await captureTab(tabId, 'jpeg', 72);
        const id = await putBlob(rt.recSessionId, dataUrlToBlob(dataUrl));
        await updateRuntime((s) => {
          s.frameBlobIds.push(id);
          const m = s.markers[s.markers.length - 1];
          if (m && m.frameIndex === undefined) m.frameIndex = s.frameBlobIds.length - 1;
        });
      } catch {
        /* tab not visible / rate limited */
      }
    }, wait);
  }

  async function ensureOffscreen() {
    const contexts = await browser.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT' as Browser.runtime.ContextType] });
    if (contexts.length) return;
    await browser.offscreen.createDocument({
      url: '/offscreen.html',
      reasons: ['USER_MEDIA' as Browser.offscreen.Reason],
      justification: 'Record the reviewed tab (and optional microphone narration) into a clip.',
    });
  }

  async function startRecording(tabId: number): Promise<RecState> {
    const rt = await getRuntime();
    if (!rt.activeSessionId) throw new Error('Start a review first');
    if (rt.rec.state !== 'idle') return rt.rec;
    await updateRuntime((s) => {
      s.markers = [];
      s.frameBlobIds = [];
      s.recSessionId = s.activeSessionId ?? undefined;
    });

    if (!IS_FIREFOX) {
      try {
        const streamId = await browser.tabCapture.getMediaStreamId({ targetTabId: tabId });
        await ensureOffscreen();
        const rec: RecState = { state: 'arming', tabId, mode: 'offscreen' };
        await updateRuntime((s) => {
          s.rec = rec;
        });
        await broadcast();
        await sendRecorder('recorder:start', { streamId, withMic: true, sessionId: rt.activeSessionId });
        return rec;
      } catch (e) {
        console.info('[ScoutIssues] tabCapture unavailable, falling back to recorder window:', e);
      }
    }
    return startWindowRecording(tabId);
  }

  async function startWindowRecording(tabId: number): Promise<RecState> {
    const rt = await getRuntime();
    const win = await browser.windows.create({
      url: browser.runtime.getURL(`/recorder.html?tab=${tabId}&session=${rt.activeSessionId}`),
      type: 'popup',
      width: 420,
      height: 360,
      focused: true,
    });
    const rec: RecState = { state: 'arming', tabId, mode: 'window' };
    await updateRuntime((s) => {
      s.rec = rec;
      s.recorderWindowId = win?.id;
    });
    await broadcast();
    return rec;
  }

  async function onRecordingStarted(mode: 'offscreen' | 'window') {
    const rt = await getRuntime();
    if (rt.rec.state === 'idle') return;
    const tabId = rt.rec.tabId;
    await updateRuntime((s) => {
      s.rec = { state: 'recording', tabId, mode, startedAt: Date.now() };
      s.markers = [{ at: 0, label: 'Recording started', type: 'nav', url: '' }];
    });
    if (mode === 'window') {
      // bring the reviewed tab back to the front
      const tab = await browser.tabs.get(tabId).catch(() => null);
      if (tab) {
        await browser.windows.update(tab.windowId, { focused: true });
        await browser.tabs.update(tabId, { active: true });
      }
    }
    await broadcast();
    scheduleFrame(tabId, 500);
  }

  async function stopRecording() {
    const rt = await getRuntime();
    if (rt.rec.state === 'idle') return;
    if (rt.rec.state === 'arming') return cancelRecording();
    await sendRecorder('recorder:stop', { sessionId: rt.recSessionId ?? '' }).catch(() => undefined);
  }

  async function cancelRecording() {
    const rt = await getRuntime();
    await sendRecorder('recorder:cancel').catch(() => undefined);
    if (rt.recorderWindowId) await browser.windows.remove(rt.recorderWindowId).catch(() => undefined);
    await updateRuntime((s) => {
      s.rec = { state: 'idle' };
      s.markers = [];
      s.frameBlobIds = [];
      s.recorderWindowId = undefined;
    });
    await broadcast();
  }

  async function onRecordingFinished(req: BgRequests['rec:finished']['req']) {
    const rt = await getRuntime();
    const tabId = rt.rec.state !== 'idle' ? rt.rec.tabId : undefined;
    const startedAt = rt.rec.state === 'recording' ? rt.rec.startedAt : Date.now();
    if (rt.recorderWindowId) await browser.windows.remove(rt.recorderWindowId).catch(() => undefined);

    if ('error' in req) {
      await updateRuntime((s) => {
        s.rec = { state: 'idle' };
        s.recorderWindowId = undefined;
      });
      if (tabId !== undefined) void sendTab(tabId, 'rec:error', { error: req.error });
      await broadcast();
      return;
    }

    // final frame of where the flow ended
    let lastFrame: string | undefined;
    if (tabId !== undefined) {
      lastFrame = await captureTab(tabId, 'jpeg', 85).catch(() => undefined);
    }
    const fresh = await getRuntime();
    const frames = fresh.frameBlobIds;
    const thumbs: string[] = [];
    for (const id of frames) {
      const b = await getBlob(id);
      thumbs.push(b ? await makeThumb(b, 180) : '');
    }
    const draft: ClipDraft = {
      clip: {
        videoBlobId: req.videoBlobId,
        mime: req.mime,
        durationMs: req.durationMs || Date.now() - startedAt,
        frameBlobIds: frames,
        markers: fresh.markers,
        hasMic: req.hasMic,
      },
      thumbs,
      lastFrame,
    };
    await updateRuntime((s) => {
      s.rec = { state: 'idle' };
      s.recorderWindowId = undefined;
    });
    await broadcast();
    if (tabId !== undefined) {
      const tab = await browser.tabs.get(tabId).catch(() => null);
      if (tab) {
        await browser.windows.update(tab.windowId, { focused: true }).catch(() => undefined);
        await browser.tabs.update(tabId, { active: true }).catch(() => undefined);
      }
      void sendTab(tabId, 'rec:done', draft);
    }
  }

  // ---------------------------------------------------------------- router
  type Handler = (payload: never, sender: Browser.runtime.MessageSender) => unknown;
  const handlers: { [K in keyof BgRequests]: (payload: BgRequests[K]['req'], sender: Browser.runtime.MessageSender) => Promise<BgRequests[K]['res']> | BgRequests[K]['res'] } = {
    'tab:state': (p, sender) => tabState((p as { tabId?: number } | undefined)?.tabId ?? sender.tab?.id),
    'session:start': (p) => startSession(p),
    'session:addTab': async (p) => {
      await updateRuntime((s) => {
        if (s.activeSessionId && !s.tabs.includes(p.tabId)) s.tabs.push(p.tabId);
      });
      await ensureContentScript(p.tabId);
      await broadcast();
      return true;
    },
    'session:finish': () => finishSession(),
    'session:resume': (p) => resumeSession(p.sessionId, p.tabId),
    'session:env': async (p) => {
      const rt = await getRuntime();
      if (!rt.activeSessionId) return;
      const s = await getSession(rt.activeSessionId);
      if (s && !s.env) await updateSession(s.id, { env: p });
    },
    'capture:visible': async (p, sender) => {
      if (!sender.tab?.id) throw new Error('No tab');
      return captureTab(sender.tab.id, p.format ?? 'png', p.quality ?? 92);
    },
    'issue:save': (p) => saveIssue(p),
    'issue:list': async () => {
      const rt = await getRuntime();
      if (!rt.activeSessionId) return [];
      return (await listIssues(rt.activeSessionId)).map(summary);
    },
    'issue:delete': async (p) => {
      const rt = await getRuntime();
      await deleteIssue(p.id);
      if (rt.activeSessionId) await renumber(rt.activeSessionId);
      await broadcast();
    },
    'events:push': (p, sender) => pushEvents(sender.tab?.id, p),
    'rec:start': async (_p, sender) => {
      const tabId = sender.tab?.id ?? (await browser.tabs.query({ active: true, currentWindow: true }))[0]?.id;
      if (tabId === undefined) throw new Error('No tab to record');
      return startRecording(tabId);
    },
    'rec:stop': () => stopRecording(),
    'rec:cancel': () => cancelRecording(),
    'rec:recorderReady': () => undefined,
    'rec:started': (p) => onRecordingStarted(p.mode),
    'rec:finished': (p) => onRecordingFinished(p),
    'open:review': (p) => openReview(p.sessionId),
    'open:library': async () => {
      await browser.tabs.create({ url: browser.runtime.getURL('/library.html') });
    },
    'open:onboarding': async () => {
      await browser.tabs.create({ url: browser.runtime.getURL('/options.html') });
    },
  };

  browser.runtime.onMessage.addListener((msg: { type?: string; payload?: unknown; target?: string }, sender, sendResponse) => {
    if (!msg || msg.target !== 'bg' || !msg.type) return;
    const h = (handlers as unknown as Record<string, Handler>)[msg.type];
    if (!h) return;
    Promise.resolve()
      .then(() => h(msg.payload as never, sender))
      .then((res) => sendResponse(res ?? null))
      .catch((e: unknown) => sendResponse({ __error: e instanceof Error ? e.message : String(e) }));
    return true;
  });

  // ---------------------------------------------------------------- tabs
  browser.tabs.onCreated.addListener(async (tab) => {
    const rt = await getRuntime();
    if (rt.activeSessionId && tab.id !== undefined && tab.openerTabId !== undefined && rt.tabs.includes(tab.openerTabId)) {
      await updateRuntime((s) => {
        s.tabs.push(tab.id!);
      });
    }
  });

  browser.tabs.onUpdated.addListener(async (tabId, info, tab) => {
    if (!info.url) return;
    const rt = await getRuntime();
    if (!rt.activeSessionId || !rt.tabs.includes(tabId)) return;
    const url = info.url;
    if (!/^https?:|^file:/.test(url)) return;
    const t = Date.now();
    await pushEvents(tabId, { trail: [{ t, type: 'nav', url }] });
    const s = await getSession(rt.activeSessionId);
    if (s && !s.pages.includes(url)) await updateSession(s.id, { pages: [...s.pages, url].slice(-200) });
    void tab;
  });

  browser.tabs.onRemoved.addListener(async (tabId) => {
    const rt = await getRuntime();
    if (rt.rec.state !== 'idle' && rt.rec.tabId === tabId) await cancelRecording();
    if (rt.tabs.includes(tabId)) {
      await updateRuntime((s) => {
        s.tabs = s.tabs.filter((t) => t !== tabId);
      });
    }
  });

  browser.windows.onRemoved.addListener(async (winId) => {
    const rt = await getRuntime();
    // recorder window closed by the user before finishing
    if (rt.recorderWindowId === winId && rt.rec.state === 'arming') await cancelRecording();
  });

  // ---------------------------------------------------------------- commands
  browser.commands.onCommand.addListener(async (command, tab) => {
    const tabId = tab?.id ?? (await browser.tabs.query({ active: true, currentWindow: true }))[0]?.id;
    if (tabId === undefined) return;
    const rt = await getRuntime();
    if (!rt.activeSessionId || !rt.tabs.includes(tabId)) return;
    if (command === 'toggle-recording') {
      if (rt.rec.state === 'idle') await startRecording(tabId).catch((e) => sendTab(tabId, 'rec:error', { error: String(e) }));
      else await stopRecording();
    } else if (command === 'mark-issue') {
      void sendTab(tabId, 'command:mark');
    }
  });

  // ---------------------------------------------------------------- lifecycle
  browser.runtime.onInstalled.addListener(async ({ reason }) => {
    const settings = await getSettings();
    if (reason === 'install' && !settings.onboarded) {
      await browser.tabs.create({ url: browser.runtime.getURL('/options.html') });
    }
  });

  browser.runtime.onStartup.addListener(async () => {
    // tab ids do not survive a browser restart: park any active session for review
    const rt = await getRuntime();
    if (rt.activeSessionId) await updateSession(rt.activeSessionId, { status: 'review', endedAt: new Date().toISOString() }).catch(() => undefined);
    await updateRuntime(() => ({ activeSessionId: null, tabs: [], rec: { state: 'idle' }, markers: [], frameBlobIds: [] }));
  });
});
