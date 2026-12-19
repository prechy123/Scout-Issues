import { render } from 'preact';
import { browser } from 'wxt/browser';
import { createShadowRootUi, type ShadowRootContentScriptUi } from 'wxt/utils/content-script-ui/shadow-root';
import { sendBg, type TabEvents, type TabState } from '@/src/core/messages';
import type { ConsoleEntry, NetworkEntry, TrailEntry } from '@/src/core/types';
import { cssSelector } from '@/src/capture/element-info';
import { collectEnv } from '@/src/capture/env';
import { disableMask, enableMask } from '@/src/capture/masking';
import { App } from './App';
import { bus } from './bus';
import './style.css';

const PROBE_TAG = '__scoutissues_probe__';

export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_idle',
  cssInjectionMode: 'ui',
  async main(ctx) {
    const w = window as unknown as { __scoutissuesContent?: boolean };
    if (w.__scoutissuesContent) return;
    w.__scoutissuesContent = true;

    let ui: ShadowRootContentScriptUi<void> | null = null;
    let tracking = false;
    let masked = false;

    // ------------------------------------------------------------ event batching
    const pending: { console: ConsoleEntry[]; network: NetworkEntry[]; trail: TrailEntry[] } = { console: [], network: [], trail: [] };
    let flushTimer: ReturnType<typeof setTimeout> | null = null;
    const flush = () => {
      flushTimer = null;
      if (!pending.console.length && !pending.network.length && !pending.trail.length) return;
      const batch = { console: pending.console.splice(0), network: pending.network.splice(0), trail: pending.trail.splice(0) };
      void sendBg('events:push', batch).catch(() => undefined);
    };
    const queue = (immediate = false) => {
      if (immediate) return flush();
      flushTimer ??= setTimeout(flush, 1200);
    };

    // nodes inside our shadow root aren't `contains()`-ed by the host, so check the composed path
    const fromUs = (e: Event) => Boolean(ui && e.composedPath().includes(ui.shadowHost));
    const isOurs = (el: EventTarget | null) => Boolean(ui && el instanceof Node && (el === ui.shadowHost || ui.shadowHost.contains(el)));
    const recording = () => bus.state?.rec.state === 'recording' && bus.state.rec.tabId === bus.state.tabId;

    // ------------------------------------------------------------ trail
    const INTERACTIVE = 'a,button,[role="button"],[role="link"],[role="tab"],[role="menuitem"],input,select,textarea,label,summary,[onclick],[tabindex]';
    const onClick = (e: MouseEvent) => {
      if (fromUs(e)) return;
      const raw = e.target as Element | null;
      if (!raw || !(raw instanceof Element)) return;
      const el = raw.closest(INTERACTIVE) ?? raw;
      const isField = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
      const text = isField ? (el.getAttribute('aria-label') ?? el.getAttribute('placeholder') ?? el.getAttribute('name') ?? '') : ((el as HTMLElement).innerText ?? '').replace(/\s+/g, ' ').trim();
      pending.trail.push({ t: Date.now(), type: 'click', url: location.href, selector: cssSelector(el), text: text.slice(0, 80) || undefined });
      queue(recording());
    };
    const onChange = (e: Event) => {
      const el = e.target as Element | null;
      if (!el || fromUs(e) || !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)) return;
      // never record the value itself
      pending.trail.push({ t: Date.now(), type: 'input', url: location.href, selector: cssSelector(el), text: el.getAttribute('aria-label') ?? el.getAttribute('name') ?? undefined });
      queue(recording());
    };
    const onSubmit = (e: Event) => {
      const el = e.target as Element | null;
      if (!el || fromUs(e)) return;
      pending.trail.push({ t: Date.now(), type: 'submit', url: location.href, selector: cssSelector(el) });
      queue(true);
    };
    let lastUrl = location.href;
    const onSpaNav = () => {
      if (location.href === lastUrl) return;
      lastUrl = location.href;
      pending.trail.push({ t: Date.now(), type: 'nav', url: location.href });
      queue(true);
    };
    let navTimer: ReturnType<typeof setInterval> | null = null;

    // ------------------------------------------------------------ probe
    const onProbe = (ev: MessageEvent) => {
      if (ev.source !== window || !ev.data || typeof ev.data !== 'object') return;
      const kind = ev.data[PROBE_TAG];
      if (!kind) return;
      const entries: { kind: 'console' | 'network'; data: never }[] = kind === 'batch' ? ev.data.entries ?? [] : kind === 'entry' ? [ev.data.entry] : [];
      for (const e of entries) {
        if (e.kind === 'console') pending.console.push(e.data);
        else if (e.kind === 'network') pending.network.push(e.data);
      }
      if (entries.length) queue();
    };

    const startTracking = () => {
      if (tracking) return;
      tracking = true;
      document.addEventListener('click', onClick, true);
      document.addEventListener('change', onChange, true);
      document.addEventListener('submit', onSubmit, true);
      window.addEventListener('message', onProbe);
      window.addEventListener('popstate', onSpaNav);
      navTimer = setInterval(onSpaNav, 800); // pushState isn't observable from the isolated world
      window.postMessage({ [PROBE_TAG]: 'subscribe' }, '*');
      void collectEnv().then((env) => sendBg('session:env', env)).catch(() => undefined);
    };
    const stopTracking = () => {
      if (!tracking) return;
      tracking = false;
      flush();
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('change', onChange, true);
      document.removeEventListener('submit', onSubmit, true);
      window.removeEventListener('message', onProbe);
      window.removeEventListener('popstate', onSpaNav);
      if (navTimer) clearInterval(navTimer);
    };

    // ------------------------------------------------------------ mount
    const mount = async () => {
      if (ui) return;
      ui = await createShadowRootUi(ctx, {
        name: 'scoutissues-ui',
        position: 'inline',
        anchor: 'html',
        append: 'last',
        isolateEvents: ['keydown', 'keyup', 'keypress', 'wheel'],
        onMount(container, _shadow, host) {
          // note: styles on `host` are overridden by WXT's `:host { all: initial !important }` reset;
          // every layer inside positions itself (fixed + max z-index).
          bus.host = host;
          bus.container = container;
          render(<App />, container);
        },
        onRemove(container) {
          if (container) render(null, container);
        },
      });
      ui.mount();
    };
    const unmount = () => {
      ui?.remove();
      ui = null;
      bus.host = null;
      bus.container = null;
    };

    const apply = async (s: TabState | null) => {
      if (!s) return;
      bus.setState(s);
      if (s.active) {
        await mount();
        startTracking();
      } else {
        stopTracking();
        unmount();
      }
      const shouldMask = s.active && recording() && s.settings.maskInputs;
      if (shouldMask && !masked) {
        enableMask();
        masked = true;
      } else if (!shouldMask && masked) {
        disableMask();
        masked = false;
      }
    };

    browser.runtime.onMessage.addListener((msg: { type: string; payload: unknown }, _sender, sendResponse) => {
      if (msg?.type === 'ping') {
        sendResponse(true);
        return;
      }
      if (msg?.type === 'state:changed') void apply(msg.payload as TabState);
      else if (msg?.type === 'rec:done') bus.emit('rec:done', msg.payload as TabEvents['rec:done']);
      else if (msg?.type === 'rec:error') bus.emit('rec:error', msg.payload as TabEvents['rec:error']);
      else if (msg?.type === 'command:mark') bus.emit('command:mark', undefined);
    });

    ctx.onInvalidated(() => {
      stopTracking();
      unmount();
    });

    // The service worker may still be waking up — retry once.
    const initial = await sendBg('tab:state').catch(() => new Promise<TabState | null>((r) => setTimeout(() => sendBg('tab:state').then(r, () => r(null)), 400)));
    await apply(initial);
  },
});
