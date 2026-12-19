import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { browser, type Browser } from 'wxt/browser';
import '@/src/ui/page.css';
import './style.css';
import { sendBg, type TabState } from '@/src/core/messages';
import { getSettings, patchSettings } from '@/src/core/settings';
import { Wordmark } from '@/src/ui/Logo';
import { IconCheck, IconChevron, IconCircle, IconFolder, IconPlus, IconSettings } from '@/src/ui/icons';

const RESTRICTED = /^(chrome|edge|brave|about|moz-extension|chrome-extension|view-source|devtools|file):|chromewebstore\.google\.com|addons\.mozilla\.org/;

function App() {
  const [tab, setTab] = useState<Browser.tabs.Tab | null>(null);
  const [state, setState] = useState<TabState | null>(null);
  const [name, setName] = useState('');
  const [reviewName, setReviewName] = useState('');
  const [hostAccess, setHostAccess] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    void (async () => {
      const [t] = await browser.tabs.query({ active: true, currentWindow: true });
      setTab(t ?? null);
      const s = await sendBg('tab:state', { tabId: t?.id });
      setState(s);
      setName((await getSettings()).reviewerName);
      setHostAccess(await browser.permissions.contains({ origins: ['<all_urls>'] }));
    })().catch((e) => setError(String(e)));
  }, []);

  const url = tab?.url ?? '';
  const restricted = !url || RESTRICTED.test(url);
  const host = (() => {
    try {
      return new URL(url).hostname.replace(/^www\./, '');
    } catch {
      return '';
    }
  })();

  const start = async () => {
    if (!tab?.id || !name.trim()) return;
    setBusy(true);
    setError('');
    try {
      if (!hostAccess) {
        const ok = await browser.permissions.request({ origins: ['<all_urls>'] });
        if (!ok) throw new Error('ScoutIssues needs access to websites to show the review dock.');
      }
      await patchSettings({ reviewerName: name.trim() });
      await sendBg('session:start', { tabId: tab.id, url, reviewer: name.trim(), name: reviewName.trim() || undefined });
      window.close();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const current = state?.current?.status === 'active' ? state.current : undefined;
  const inThisTab = Boolean(state?.active);

  return (
    <main class="pop">
      <header class="pop-head">
        <Wordmark size={19} />
        <div class="pop-head-actions">
          <button class="btn btn-ghost btn-icon" title="Library" onClick={() => void sendBg('open:library').then(() => window.close())}>
            <IconFolder size={18} />
          </button>
          <button class="btn btn-ghost btn-icon" title="Settings" onClick={() => void browser.runtime.openOptionsPage().then(() => window.close())}>
            <IconSettings size={18} />
          </button>
        </div>
      </header>

      {!state && !error && (
        <div class="pop-loading">
          <span class="spinner" />
        </div>
      )}

      {state && current && (
        <section class="pop-body">
          <div class="pop-live">
            <span class="live-dot" /> Reviewing <b>{current.host.replace(/^www\./, '')}</b>
          </div>
          <div class="pop-stat">
            <span class="big">{state.issueCount}</span>
            <span class="muted">issue{state.issueCount === 1 ? '' : 's'} raised</span>
          </div>
          {!inThisTab && !restricted && (
            <button
              class="btn btn-dark"
              onClick={async () => {
                if (!tab?.id) return;
                await sendBg('session:addTab', { tabId: tab.id });
                window.close();
              }}
            >
              <IconPlus size={16} /> Review this tab too
            </button>
          )}
          {inThisTab && <p class="muted small">Use the dock on the right edge of the page to circle issues and record clips.</p>}
          <button
            class="btn btn-primary btn-lg"
            onClick={async () => {
              await sendBg('session:finish');
              window.close();
            }}
          >
            <IconCheck /> Finish & export
          </button>
        </section>
      )}

      {state && !current && restricted && (
        <section class="pop-body">
          <h2>
            Open a website<span class="dot">.</span>
          </h2>
          <p class="muted">ScoutIssues can't run on browser pages or extension stores. Go to the site you want to review, then click the icon again.</p>
        </section>
      )}

      {state && !current && !restricted && (
        <form
          class="pop-body"
          onSubmit={(e) => {
            e.preventDefault();
            void start();
          }}
        >
          <h2>
            Review <span class="marker">{host}</span>
          </h2>
          <label class="field">
            <span>Your name</span>
            <input class="input" value={name} placeholder="e.g. Ada (Design)" required autoFocus={!name} onInput={(e) => setName(e.currentTarget.value)} />
          </label>
          <label class="field">
            <span>Review name · optional</span>
            <input class="input" value={reviewName} placeholder={`${host} review`} onInput={(e) => setReviewName(e.currentTarget.value)} />
          </label>
          <button class="btn btn-primary btn-lg" type="submit" disabled={busy || !name.trim()}>
            {busy ? <span class="spinner" /> : <IconCircle size={20} />} Start reviewing <IconChevron size={16} />
          </button>
          {!hostAccess && <p class="muted small">Your browser will ask to let ScoutIssues show its dock on websites.</p>}
        </form>
      )}

      {error && <p class="pop-error">{error}</p>}
    </main>
  );
}

render(<App />, document.getElementById('app')!);
