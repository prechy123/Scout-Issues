import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { browser } from 'wxt/browser';
import '@/src/ui/page.css';
import './style.css';
import { deleteIssue, getSession, listIssues, putIssue, sessionBytes, updateSession } from '@/src/core/db';
import { sendBg } from '@/src/core/messages';
import type { Issue, Session } from '@/src/core/types';
import { defaultZipName, formatBytes } from '@/src/core/util';
import { exportSession, safeZipName } from '@/src/export/run';
import { IssueCard } from '@/src/ui/IssueCard';
import { useToast } from '@/src/ui/hooks';
import { Wordmark } from '@/src/ui/Logo';
import { IconCircle, IconDownload, IconFolder } from '@/src/ui/icons';

const sessionId = new URLSearchParams(location.search).get('session') ?? '';

function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [zipName, setZipName] = useState('');
  const [reviewer, setReviewer] = useState('');
  const [bytes, setBytes] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [done, setDone] = useState<{ filename: string; downloadId: number } | null>(null);
  const [toast, show] = useToast();

  const load = async () => {
    const s = await getSession(sessionId);
    setSession(s ?? null);
    if (!s) return;
    setIssues(await listIssues(sessionId));
    setZipName((z) => z || (s.status === 'saved' ? s.name : defaultZipName(s.host, new Date(s.startedAt))));
    setReviewer((r) => r || s.reviewer);
    setBytes(await sessionBytes(sessionId));
  };

  useEffect(() => {
    void load();
  }, []);

  if (session === undefined) return null;
  if (session === null)
    return (
      <div class="empty">
        <h2>Review not found.</h2>
        <p>It may have been deleted.</p>
        <button class="btn" onClick={() => void sendBg('open:library')}>
          Open Library
        </button>
      </div>
    );

  const remove = async (id: string) => {
    await deleteIssue(id);
    // keep numbering sequential
    const rest = (await listIssues(sessionId)).map((i, idx) => ({ ...i, number: idx + 1 }));
    for (const i of rest) await putIssue(i);
    await updateSession(sessionId, { issueCount: rest.length });
    setIssues(rest);
    setBytes(await sessionBytes(sessionId));
    show('Issue removed');
  };

  const doExport = async () => {
    if (!zipName.trim()) return;
    setExporting(true);
    try {
      if (reviewer.trim() !== session.reviewer) await updateSession(sessionId, { reviewer: reviewer.trim() });
      const res = await exportSession(sessionId, safeZipName(zipName));
      setDone({ filename: res.filename, downloadId: res.downloadId });
      setSession((await getSession(sessionId)) ?? null);
    } catch (e) {
      show(`Export failed: ${e instanceof Error ? e.message : e}`, 6000);
    } finally {
      setExporting(false);
    }
  };

  const counts = issues.reduce<Record<string, number>>((m, i) => ((m[i.type] = (m[i.type] ?? 0) + 1), m), {});

  return (
    <div class="rv">
      <header class="rv-top">
        <Wordmark size={20} />
        <nav>
          <button class="btn btn-sm btn-ghost" onClick={() => void sendBg('open:library')}>
            <IconFolder size={16} /> Library
          </button>
        </nav>
      </header>

      <section class="rv-hero">
        <div>
          <p class="eyebrow">{session.status === 'saved' ? 'Exported review' : 'Finish your review'}</p>
          <h1>
            {issues.length} issue{issues.length === 1 ? '' : 's'} on <span class="marker">{session.host.replace(/^www\./, '')}</span>
            <span class="dot">.</span>
          </h1>
          <p class="muted">
            {Object.entries(counts)
              .map(([k, v]) => `${v} ${k}`)
              .join(' · ') || 'No issues yet'}{' '}
            · {new Date(session.startedAt).toLocaleString()} · {formatBytes(bytes)}
          </p>
        </div>
      </section>

      <section class="rv-export card">
        <label class="field grow">
          <span>Zip file name</span>
          <div class="zipname">
            <input class="input" value={zipName} onInput={(e) => setZipName(e.currentTarget.value)} placeholder="my-site-review" />
            <span class="muted mono">.zip</span>
          </div>
        </label>
        <label class="field">
          <span>Reviewer</span>
          <input class="input" value={reviewer} onInput={(e) => setReviewer(e.currentTarget.value)} />
        </label>
        <button class="btn btn-primary btn-lg" onClick={() => void doExport()} disabled={exporting || !zipName.trim() || !issues.length}>
          {exporting ? <span class="spinner" /> : <IconDownload />} {session.status === 'saved' ? 'Export again' : 'Export zip'}
        </button>
      </section>

      {done && (
        <section class="rv-done">
          <div>
            <b>Saved to your Downloads</b> as <code>{done.filename}</code>. It's also kept in your Library.
            <br />
            <span class="muted">Send the zip to your developer, or unzip it and give the folder to your AI with PROMPT.md.</span>
          </div>
          <div class="rv-done-actions">
            <button class="btn btn-sm" onClick={() => browser.downloads.show(done.downloadId)}>
              <IconFolder size={15} /> Show in folder
            </button>
            <button class="btn btn-sm btn-dark" onClick={() => void sendBg('open:library')}>
              Open Library
            </button>
          </div>
        </section>
      )}

      {issues.length === 0 ? (
        <div class="empty">
          <h2>No issues in this review.</h2>
          <p>Go back to the site to circle something.</p>
        </div>
      ) : (
        <section class="rv-grid">
          {issues.map((i) => (
            <IssueCard key={i.id} issue={i} onChange={(n) => setIssues((xs) => xs.map((x) => (x.id === n.id ? n : x)))} onDelete={() => void remove(i.id)} />
          ))}
        </section>
      )}

      <footer class="rv-foot">
        <button
          class="btn"
          onClick={async () => {
            try {
              await sendBg('session:resume', { sessionId });
            } catch (e) {
              show(e instanceof Error ? e.message : String(e), 5000);
            }
          }}
        >
          <IconCircle size={17} /> Keep reviewing
        </button>
      </footer>
      {toast && <div class="toast">{toast}</div>}
    </div>
  );
}

render(<App />, document.getElementById('app')!);
