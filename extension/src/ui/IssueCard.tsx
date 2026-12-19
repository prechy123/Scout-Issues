import { useRef, useState } from 'preact/hooks';
import { deleteBlob, putIssue } from '../core/db';
import { ISSUE_TYPES, PRIORITIES, type Issue } from '../core/types';
import { formatDuration } from '../core/util';
import { useBlobUrl } from './hooks';
import { IconExternal, IconMic, IconTrash } from './icons';

/** Editable issue card used on the review page. */
export function IssueCard({ issue, onChange, onDelete }: { issue: Issue; onChange(i: Issue): void; onDelete(): void }) {
  const img = useBlobUrl(issue.assets.annotated ?? issue.assets.full);
  const full = useBlobUrl(issue.assets.full);
  const cropUrl = useBlobUrl(issue.assets.crop);
  const voice = useBlobUrl(issue.descriptionSource !== 'typed' ? issue.assets.voice : undefined);
  const video = useBlobUrl(issue.clip?.videoBlobId);
  const [text, setText] = useState(issue.description);
  const [confirm, setConfirm] = useState(false);
  const [showFull, setShowFull] = useState(false);
  const videoEl = useRef<HTMLVideoElement>(null);
  const hasVoice = Boolean(issue.assets.voice) && issue.descriptionSource !== 'typed';
  const willDropVoice = hasVoice && text.trim() !== issue.description.trim();

  const save = async (patch: Partial<Issue>) => {
    const next = { ...issue, ...patch, updatedAt: new Date().toISOString() };
    await putIssue(next);
    onChange(next);
  };

  const commitText = async () => {
    if (text.trim() === issue.description.trim()) return;
    if (hasVoice && issue.assets.voice) {
      // the ScoutIssues rule: an edited transcript replaces the voice note
      await deleteBlob(issue.assets.voice);
      await save({ description: text.trim(), descriptionSource: 'typed', assets: { ...issue.assets, voice: undefined, voiceMime: undefined } });
    } else {
      await save({ description: text.trim(), descriptionSource: 'typed' });
    }
  };

  const el = issue.elements[0];
  const errors = issue.console.filter((c) => c.level === 'error' || c.level === 'uncaught' || c.level === 'unhandledrejection').length;

  return (
    <article class="ic card">
      <div class="ic-media">
        {video ? (
          <div class="ic-video">
            <video
              ref={videoEl}
              src={video}
              controls
              preload="metadata"
              onLoadedMetadata={(e) => {
                // MediaRecorder webm has no duration/cues; seeking far forward makes Chrome compute it
                const v = e.currentTarget;
                if (v.duration === Infinity || Number.isNaN(v.duration)) {
                  v.currentTime = 1e101;
                  v.addEventListener('durationchange', () => (v.currentTime = 0), { once: true });
                }
              }}
            />
            {issue.clip && issue.clip.markers.length > 1 && (
              <ol class="ic-markers">
                {issue.clip.markers
                  .filter((m) => m.at > 0)
                  .map((m, i) => (
                    <li key={i}>
                      <button
                        onClick={() => {
                          if (videoEl.current) {
                            videoEl.current.currentTime = m.at / 1000;
                            void videoEl.current.play();
                          }
                        }}
                      >
                        <span class="ts">{formatDuration(m.at)}</span> {m.label}
                      </button>
                    </li>
                  ))}
              </ol>
            )}
          </div>
        ) : null}
        {img && (
          <button class="ic-shot" onClick={() => setShowFull((v) => !v)} title="Toggle full screenshot">
            <img src={showFull && full ? full : img} alt={`Issue ${issue.number}`} loading="lazy" />
            {cropUrl && !showFull && <img class="ic-crop" src={cropUrl} alt="Close-up" />}
          </button>
        )}
      </div>

      <div class="ic-body">
        <header class="ic-head">
          <span class="ic-num">#{issue.number}</span>
          <a class="ic-page" href={issue.page.url} target="_blank" rel="noreferrer" title={issue.page.url}>
            {issue.page.path || '/'} <IconExternal size={12} />
          </a>
          {confirm ? (
            <span class="ic-confirm">
              <button class="btn btn-sm btn-primary" onClick={onDelete}>
                Delete
              </button>
              <button class="btn btn-sm btn-ghost" onClick={() => setConfirm(false)}>
                Keep
              </button>
            </span>
          ) : (
            <button class="btn btn-ghost btn-icon btn-danger" onClick={() => setConfirm(true)} aria-label={`Delete issue ${issue.number}`}>
              <IconTrash size={17} />
            </button>
          )}
        </header>

        <div class="chips">
          {ISSUE_TYPES.map((t) => (
            <button key={t.id} class={`chip t-${t.id}`} aria-pressed={issue.type === t.id} onClick={() => void save({ type: t.id })}>
              {t.label}
            </button>
          ))}
          <span class="ic-sep" />
          {PRIORITIES.map((p) => (
            <button key={p.id} class={`chip p-${p.id}`} aria-pressed={issue.priority === p.id} onClick={() => void save({ priority: p.id })}>
              {p.label}
            </button>
          ))}
        </div>

        <textarea
          class="textarea"
          value={text}
          rows={3}
          placeholder={hasVoice ? 'Voice note only. Type to replace it with text.' : 'Describe the change…'}
          onInput={(e) => setText(e.currentTarget.value)}
          onBlur={() => void commitText()}
        />
        {willDropVoice && <p class="ic-warn">Saving this edit removes the voice note. Your text becomes the only instruction.</p>}

        {voice && (
          <div class="ic-voice">
            <IconMic size={15} />
            <audio src={voice} controls preload="metadata" />
            <span class="muted small">{issue.descriptionSource === 'transcript' ? 'transcript + audio' : 'audio only'}</span>
          </div>
        )}

        <dl class="ic-meta">
          {el && (
            <>
              <dt>Element</dt>
              <dd>
                <code class="dom" title={el.selector}>
                  {el.selector}
                </code>
                {el.text && <span class="muted"> “{el.text.slice(0, 80)}”</span>}
              </dd>
            </>
          )}
          <dt>Viewport</dt>
          <dd>
            {issue.page.viewport.width}×{issue.page.viewport.height} @{issue.page.devicePixelRatio}x · {issue.env.browser.name} {issue.env.browser.version} · {issue.env.os.name}
          </dd>
          {(errors > 0 || issue.network.length > 0) && (
            <>
              <dt>Signals</dt>
              <dd>
                {errors > 0 && <span class="tag t-bug">{errors} console error{errors > 1 ? 's' : ''}</span>}{' '}
                {issue.network.length > 0 && <span class="tag t-bug">{issue.network.length} failed request{issue.network.length > 1 ? 's' : ''}</span>}
              </dd>
            </>
          )}
        </dl>
      </div>
    </article>
  );
}
