import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { browser } from 'wxt/browser';
import '@/src/ui/page.css';
import './style.css';
import { deleteSession, listIssues, listSessions, sessionBytes, updateSession } from '@/src/core/db';
import { sendBg } from '@/src/core/messages';
import type { Session } from '@/src/core/types';
import { defaultZipName, formatBytes } from '@/src/core/util';
import { exportSession, safeZipName, shareSessionZip } from '@/src/export/run';
import { useToast } from '@/src/ui/hooks';
import { Wordmark } from '@/src/ui/Logo';
import { IconDownload, IconEdit, IconFolder, IconSettings, IconShare, IconTrash } from '@/src/ui/icons';

interface Row {
  session: Session;
  bytes: number;
  thumb?: string;
}

const STATUS = { active: 'In progress', review: 'Not exported', saved: 'Exported' } as const;

function App() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [usage, setUsage] = useState<{ used: number; quota: number } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, show] = useToast();

  const load = async () => {
    const sessions = await listSessions();
    const out: Row[] = [];
    for (const s of sessions) {
      const issues = await listIssues(s.id);
      out.push({ session: s, bytes: await sessionBytes(s.id), thumb: issues.find((i) => i.thumb)?.thumb });
    }
    setRows(out);
    const est = await navigator.storage?.estimate?.();
    if (est?.usage !== undefined) setUsage({ used: est.usage, quota: est.quota ?? 0 });
  };

  useEffect(() => {
    void load();
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  const nameOf = (s: Session) => (s.status === 'saved' ? s.name : defaultZipName(s.host, new Date(s.startedAt)));

  const download = async (s: Session) => {
    setBusy(s.id);
    try {
      const r = await exportSession(s.id, safeZipName(nameOf(s)));
      show(`Saved ${r.filename}`);
      await load();
    } catch (e) {
      show(`Failed: ${e instanceof Error ? e.message : e}`, 5000);
    } finally {
      setBusy(null);
    }
  };

  const share = async (s: Session) => {
    setBusy(s.id);
    try {
      const ok = await shareSessionZip(s.id, safeZipName(nameOf(s)));
      if (!ok) {
        if (s.downloadId !== undefined) {
          browser.downloads.show(s.downloadId);
          show('Sharing isn’t available here, so we opened the zip in your file manager instead.', 4000);
        } else {
          await download(s);
          show('Saved to Downloads. Share the file from there.', 4000);
        }
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) show(String(e), 4000);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div class="lib">
      <header class="lib-top">
        <Wordmark size={20} />
        <button class="btn btn-sm btn-ghost" onClick={() => void browser.runtime.openOptionsPage()}>
          <IconSettings size={16} /> Settings
        </button>
      </header>

      <section class="lib-hero">
        <h1>
          Library<span class="dot">.</span>
        </h1>
        {usage && (
          <div class="meter" title={`${formatBytes(usage.used)} used`}>
            <span class="muted small">{formatBytes(usage.used)} stored on this device</span>
            <div class="bar">
              <i style={{ width: `${Math.min(100, Math.max(1, (usage.used / Math.max(usage.quota, 1)) * 100))}%` }} />
            </div>
          </div>
        )}
      </section>

      {rows === null && <div class="empty">Loading…</div>}
      {rows?.length === 0 && (
        <div class="empty">
          <h2>Nothing here yet.</h2>
          <p>Open any website, click the ScoutIssues icon and start your first review.</p>
        </div>
      )}

      <section class="lib-list">
        {rows?.map(({ session: s, bytes, thumb }) => (
          <article key={s.id} class="lib-row">
            <button class="lib-thumb" onClick={() => void sendBg('open:review', { sessionId: s.id })} aria-label="Open">
              {thumb ? <img src={thumb} alt="" /> : <span>{s.issueCount}</span>}
            </button>
            <div class="lib-main">
              {renaming === s.id ? (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const v = (new FormData(e.currentTarget).get('name') as string).trim();
                    if (v) await updateSession(s.id, { name: safeZipName(v), status: s.status === 'review' ? 'review' : s.status });
                    setRenaming(null);
                    await load();
                  }}
                >
                  <input class="input" name="name" defaultValue={nameOf(s)} autoFocus onBlur={(e) => e.currentTarget.form?.requestSubmit()} />
                </form>
              ) : (
                <h3 onDblClick={() => setRenaming(s.id)}>
                  {nameOf(s)}
                  <span class="mono muted">.zip</span>
                </h3>
              )}
              <p class="muted small">
                <span class={`tag ${s.status === 'saved' ? 'ok' : s.status === 'active' ? 'live' : ''}`}>{STATUS[s.status]}</span> {s.host.replace(/^www\./, '')} · {s.issueCount} issue
                {s.issueCount === 1 ? '' : 's'} · {new Date(s.startedAt).toLocaleDateString()} · {formatBytes(bytes)}
                {s.reviewer && ` · ${s.reviewer}`}
              </p>
            </div>
            <div class="lib-actions">
              {busy === s.id ? (
                <span class="spinner" />
              ) : confirmDel === s.id ? (
                <>
                  <button
                    class="btn btn-sm btn-primary"
                    onClick={async () => {
                      await deleteSession(s.id);
                      setConfirmDel(null);
                      show('Review deleted');
                      await load();
                    }}
                  >
                    Delete forever
                  </button>
                  <button class="btn btn-sm btn-ghost" onClick={() => setConfirmDel(null)}>
                    Keep
                  </button>
                </>
              ) : (
                <>
                  <button class="btn btn-sm" onClick={() => void sendBg('open:review', { sessionId: s.id })}>
                    Open
                  </button>
                  <button class="btn btn-icon btn-ghost" title="Download zip" onClick={() => void download(s)} disabled={!s.issueCount}>
                    <IconDownload size={17} />
                  </button>
                  <button class="btn btn-icon btn-ghost" title="Share" onClick={() => void share(s)} disabled={!s.issueCount}>
                    <IconShare size={17} />
                  </button>
                  {s.downloadId !== undefined && (
                    <button class="btn btn-icon btn-ghost" title="Show in folder" onClick={() => {
                        try {
                          browser.downloads.show(s.downloadId!);
                        } catch {
                          show('File was moved or deleted. Download it again.');
                        }
                      }}>
                      <IconFolder size={17} />
                    </button>
                  )}
                  <button class="btn btn-icon btn-ghost" title="Rename" onClick={() => setRenaming(s.id)}>
                    <IconEdit size={17} />
                  </button>
                  <button class="btn btn-icon btn-ghost btn-danger" title="Delete" onClick={() => setConfirmDel(s.id)} disabled={s.status === 'active'}>
                    <IconTrash size={17} />
                  </button>
                </>
              )}
            </div>
          </article>
        ))}
      </section>
      {toast && <div class="toast">{toast}</div>}
    </div>
  );
}

render(<App />, document.getElementById('app')!);
