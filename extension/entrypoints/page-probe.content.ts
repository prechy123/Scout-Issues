/**
 * Runs in the page's MAIN world at document_start.
 * Keeps a small in-memory ring buffer of console output, uncaught errors and FAILED network
 * requests (no bodies, no headers). Nothing leaves the page unless a ScoutIssues review is
 * active in this tab, in which case the isolated content script subscribes via postMessage.
 */
export default defineContentScript({
  matches: ['<all_urls>'],
  world: 'MAIN',
  runAt: 'document_start',
  allFrames: false,
  main() {
    const w = window as unknown as { __scoutissuesProbe?: boolean };
    if (w.__scoutissuesProbe) return;
    w.__scoutissuesProbe = true;

    const TAG = '__scoutissues_probe__';
    const MAX = 200;
    type Entry = { kind: 'console' | 'network'; data: Record<string, unknown> };
    const buffer: Entry[] = [];
    let subscribed = false;

    const emit = (e: Entry) => {
      if (subscribed) window.postMessage({ [TAG]: 'entry', entry: e }, '*');
      else {
        buffer.push(e);
        if (buffer.length > MAX) buffer.shift();
      }
    };

    window.addEventListener('message', (ev) => {
      if (ev.source !== window || !ev.data || ev.data[TAG] !== 'subscribe') return;
      subscribed = true;
      window.postMessage({ [TAG]: 'batch', entries: buffer.splice(0) }, '*');
    });

    const fmt = (v: unknown, depth = 0): string => {
      try {
        if (typeof v === 'string') return v;
        if (v instanceof Error) return `${v.name}: ${v.message}`;
        if (v === undefined) return 'undefined';
        if (typeof v === 'function') return `[Function ${v.name || 'anonymous'}]`;
        if (typeof v !== 'object' || v === null) return String(v);
        if (typeof Element !== 'undefined' && v instanceof Element) return `<${v.tagName.toLowerCase()}${v.id ? '#' + v.id : ''}>`;
        if (depth > 1) return Array.isArray(v) ? '[…]' : '{…}';
        const s = JSON.stringify(v, (_k, val) => (typeof val === 'object' && val !== null && depth > 0 ? '[Object]' : val));
        return s && s.length > 500 ? s.slice(0, 500) + '…' : s ?? String(v);
      } catch {
        return '[unserializable]';
      }
    };
    const now = () => Date.now();

    // ---- console
    for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      const orig = console[level];
      console[level] = function (...args: unknown[]) {
        try {
          const err = args.find((a) => a instanceof Error) as Error | undefined;
          emit({
            kind: 'console',
            data: {
              t: now(),
              level,
              message: args.map((a) => fmt(a)).join(' ').slice(0, 1500),
              stack: err?.stack?.slice(0, 2000),
              url: location.href,
            },
          });
        } catch {
          /* never break the page */
        }
        return orig.apply(this, args);
      };
    }

    window.addEventListener('error', (e) => {
      if (!(e instanceof ErrorEvent)) return; // resource load errors are handled as network-ish noise
      emit({
        kind: 'console',
        data: {
          t: now(),
          level: 'uncaught',
          message: `${e.message} (${e.filename}:${e.lineno}:${e.colno})`,
          stack: (e.error as Error | undefined)?.stack?.slice(0, 2000),
          url: location.href,
        },
      });
    });
    window.addEventListener('unhandledrejection', (e) => {
      const r = e.reason as unknown;
      emit({
        kind: 'console',
        data: {
          t: now(),
          level: 'unhandledrejection',
          message: fmt(r),
          stack: r instanceof Error ? r.stack?.slice(0, 2000) : undefined,
          url: location.href,
        },
      });
    });

    // ---- network (failed only)
    const stripQuery = (u: string) => {
      try {
        const x = new URL(u, location.href);
        // keep param names, drop values (they often contain tokens)
        const keys = [...x.searchParams.keys()];
        return x.origin + x.pathname + (keys.length ? '?' + keys.map((k) => `${k}=…`).join('&') : '');
      } catch {
        return u;
      }
    };

    const origFetch = window.fetch;
    if (origFetch) {
      window.fetch = async function (this: unknown, input: RequestInfo | URL, init?: RequestInit) {
        const start = performance.now();
        const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
        const url = input instanceof Request ? input.url : String(input);
        try {
          const res = await origFetch.call(this, input, init);
          if (!res.ok) {
            emit({
              kind: 'network',
              data: { t: now(), kind: 'fetch', method, url: stripQuery(url), status: res.status, statusText: res.statusText, ok: false, durationMs: Math.round(performance.now() - start), pageUrl: location.href },
            });
          }
          return res;
        } catch (err) {
          if (!(err instanceof DOMException && err.name === 'AbortError')) {
            emit({
              kind: 'network',
              data: { t: now(), kind: 'fetch', method, url: stripQuery(url), status: 0, ok: false, durationMs: Math.round(performance.now() - start), error: fmt(err), pageUrl: location.href },
            });
          }
          throw err;
        }
      } as typeof fetch;
    }

    const XHR = XMLHttpRequest.prototype;
    const origOpen = XHR.open;
    const origSend = XHR.send;
    type Meta = { method: string; url: string; start: number };
    const meta = new WeakMap<XMLHttpRequest, Meta>();
    XHR.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
      meta.set(this, { method: String(method).toUpperCase(), url: String(url), start: 0 });
      return (origOpen as (...a: unknown[]) => void).call(this, method, url, ...rest);
    } as typeof XHR.open;
    XHR.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
      const m = meta.get(this);
      if (m) {
        m.start = performance.now();
        this.addEventListener('loadend', () => {
          if (this.status === 0 || this.status >= 400) {
            emit({
              kind: 'network',
              data: { t: now(), kind: 'xhr', method: m.method, url: stripQuery(m.url), status: this.status, statusText: this.statusText, ok: false, durationMs: Math.round(performance.now() - m.start), error: this.status === 0 ? 'network error / blocked' : undefined, pageUrl: location.href },
            });
          }
        });
      }
      return origSend.call(this, body);
    };
  },
});
