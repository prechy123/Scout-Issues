import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ClipDraft } from '@/src/core/messages';
import { ISSUE_TYPES, PRIORITIES, type DescriptionSource, type IssueType, type Priority } from '@/src/core/types';
import { formatDuration } from '@/src/core/util';
import { isEdited, resolveDescription } from '@/src/voice/rule';
import { speechSupported, startVoice, type VoiceResult, type VoiceSession } from '@/src/voice/recorder';
import { IconArrow, IconCircle, IconMic, IconStop, IconTrash, IconUndo, IconX } from '@/src/ui/icons';
import type { MarkResult } from './App';
import { blobToDataUrl } from './capture';

export interface ComposerResult {
  type: IssueType;
  priority: Priority;
  description: string;
  source: DescriptionSource;
  transcript?: string;
  audio?: { dataUrl: string; mime: string };
}

interface Props {
  number: number;
  result: MarkResult;
  clip?: ClipDraft;
  speech: boolean;
  onBack?: () => void;
  onMarkScreen?: () => void;
  onCancel(): void;
  onSave(r: ComposerResult): void;
  notify(text: string, tone?: 'error'): void;
}

export function Composer(p: Props) {
  const [type, setType] = useState<IssueType>(p.clip ? 'bug' : 'change');
  const [priority, setPriority] = useState<Priority>('medium');
  const [text, setText] = useState('');
  const [voice, setVoice] = useState<VoiceResult | null>(null);
  const [baseline, setBaseline] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [interim, setInterim] = useState('');
  const [level, setLevel] = useState(0);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const session = useRef<VoiceSession | null>(null);
  const textBefore = useRef('');
  const ta = useRef<HTMLTextAreaElement>(null);
  const canTranscribe = p.speech && speechSupported();

  const state = { text, baseline, transcript: voice?.transcript ?? '', hasAudio: Boolean(voice) };
  const edited = isEdited(state);

  useEffect(() => {
    setTimeout(() => ta.current?.focus(), 50);
    return () => session.current?.cancel();
  }, []);

  useEffect(() => {
    if (!voice) return setAudioUrl(null);
    const u = URL.createObjectURL(voice.blob);
    setAudioUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [voice]);

  // input level animation
  useEffect(() => {
    if (!recording) return;
    let raf = 0;
    const tick = () => {
      setLevel(session.current?.level() ?? 0);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [recording]);

  const startRec = async () => {
    try {
      textBefore.current = text.trim();
      setInterim('');
      session.current = await startVoice({
        speech: p.speech,
        onTranscript: (final, int) => {
          if (!session.current) return; // recording already stopped
          setText([textBefore.current, final].filter(Boolean).join(textBefore.current ? '\n' : ''));
          setInterim(int);
        },
      });
      setRecording(true);
    } catch (e) {
      const blocked = e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
      p.notify(
        blocked ? 'Microphone is blocked on this site. Allow it in the address bar, or type instead.' : `Microphone error: ${String(e)}`,
        'error',
      );
    }
  };

  const stopRec = async () => {
    const s = session.current;
    session.current = null;
    setRecording(false);
    setInterim('');
    if (!s) return;
    const res = await s.stop();
    const combined = [textBefore.current, res.transcript].filter(Boolean).join(textBefore.current ? '\n' : '');
    setText(combined);
    setBaseline(combined);
    setVoice(res);
  };

  const dropVoice = () => {
    setVoice(null);
    setBaseline(null);
  };

  const undoEdit = () => baseline !== null && setText(baseline);

  const canSave = Boolean(text.trim() || voice) && !recording;

  const save = async () => {
    if (!canSave) return;
    const r = resolveDescription(state);
    p.onSave({
      type,
      priority,
      description: r.description,
      source: r.source,
      transcript: r.transcript,
      audio: r.keepAudio && voice ? { dataUrl: await blobToDataUrl(voice.blob), mime: voice.mime } : undefined,
    });
  };

  const el = p.result.elements[0];
  const markers = useMemo(() => p.clip?.clip.markers.filter((m) => m.at > 0) ?? [], [p.clip]);

  return (
    <div
      class="si-composer"
      role="dialog"
      aria-label={`Issue ${p.number}`}
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
          e.preventDefault();
          void save();
        }
        if (e.key === 'Escape' && !recording) {
          e.preventDefault();
          p.onCancel();
        }
      }}
    >
      <header class="si-composer-head">
        <span class="si-issue-num">
          Issue <b>#{p.number}</b>
        </span>
        <button class="si-icon-btn" onClick={p.onCancel} aria-label="Discard issue">
          <IconX size={18} />
        </button>
      </header>

      <div class="si-composer-body">
        {p.clip ? (
          <section class="si-clip">
            <div class="si-clip-head">
              <span class="si-rec-dot is-static" /> Clip · <span class="si-mono">{formatDuration(p.clip.clip.durationMs)}</span>
              {p.clip.clip.hasMic && <span class="si-muted">· with narration</span>}
            </div>
            {p.clip.thumbs.some(Boolean) && (
              <div class="si-strip">
                {p.clip.thumbs.map((t, i) => t && <img key={i} src={t} alt={`Frame ${i + 1}`} />)}
              </div>
            )}
            {markers.length > 0 && (
              <ol class="si-markers">
                {markers.slice(0, 8).map((m, i) => (
                  <li key={i}>
                    <span class="si-ts">{formatDuration(m.at)}</span> {m.label}
                  </li>
                ))}
                {markers.length > 8 && <li class="si-muted">+{markers.length - 8} more steps</li>}
              </ol>
            )}
            {p.onMarkScreen && (
              <button class="si-btn si-btn-sm" onClick={p.onMarkScreen}>
                <IconCircle size={15} /> {p.result.shapes.length ? 'Re-mark the screen' : 'Also circle something on screen'}
              </button>
            )}
          </section>
        ) : (
          p.result.thumb && (
            <figure class="si-preview">
              <img src={p.result.thumb} alt="Marked area" />
              {p.onBack && (
                <button class="si-btn si-btn-sm si-preview-edit" onClick={p.onBack}>
                  <IconUndo size={14} /> Edit marks
                </button>
              )}
            </figure>
          )
        )}

        {el && (
          <div class="si-target" title={el.selector}>
            <code class="si-dom">{el.selector.length > 70 ? '…' + el.selector.slice(-70) : el.selector}</code>
            {el.text && <span class="si-muted">“{el.text.slice(0, 60)}”</span>}
          </div>
        )}

        <div class="si-field">
          <span class="si-label">What kind of change?</span>
          <div class="si-chips">
            {ISSUE_TYPES.map((t) => (
              <button key={t.id} class={`si-chip t-${t.id}`} aria-pressed={type === t.id} onClick={() => setType(t.id)} title={t.hint}>
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div class="si-field">
          <span class="si-label">Priority</span>
          <div class="si-seg">
            {PRIORITIES.map((pr) => (
              <button key={pr.id} class={`p-${pr.id}`} aria-pressed={priority === pr.id} onClick={() => setPriority(pr.id)}>
                {pr.label}
              </button>
            ))}
          </div>
        </div>

        <div class="si-field">
          <span class="si-label">
            Explain it
            <span class="si-muted">{canTranscribe ? ' · type or talk' : ' · type, or record a voice note'}</span>
          </span>
          <div class={`si-desc ${recording ? 'is-recording' : ''}`}>
            <textarea
              ref={ta}
              value={text}
              readOnly={recording && canTranscribe}
              placeholder={
                type === 'add'
                  ? 'What should be added here?'
                  : type === 'remove'
                    ? 'What should be removed, and why?'
                    : type === 'bug'
                      ? 'What happened, and what did you expect?'
                      : 'What should change? e.g. “Make this button full-width and use our red.”'
              }
              onInput={(e) => setText(e.currentTarget.value)}
              rows={5}
            />
            {recording && interim && <div class="si-interim">{interim}…</div>}
            <div class="si-desc-bar">
              {recording ? (
                <button class="si-mic is-live" onClick={() => void stopRec()} aria-label="Stop voice note">
                  <span class="si-mic-ring" style={{ transform: `scale(${1 + level * 0.9})` }} />
                  <IconStop size={16} />
                </button>
              ) : (
                <button class="si-mic" onClick={() => void startRec()} aria-label="Record voice note">
                  <IconMic size={17} />
                </button>
              )}
              <span class="si-desc-status">
                {recording ? (
                  <Wave level={level} />
                ) : voice ? (
                  <span class="si-voice-pill">
                    {audioUrl && <audio src={audioUrl} controls preload="metadata" />}
                    <button class="si-icon-btn" onClick={dropVoice} aria-label="Delete voice note">
                      <IconTrash size={15} />
                    </button>
                  </span>
                ) : (
                  <span class="si-muted">{canTranscribe ? 'Tap the mic to talk. It turns into text.' : 'Tap the mic to record a voice note.'}</span>
                )}
              </span>
            </div>
          </div>
          {voice && edited && (
            <div class="si-notice">
              Your text will <b>replace</b> the voice note. The audio won't be included.
              <button class="si-link" onClick={undoEdit}>
                Undo edit
              </button>
            </div>
          )}
          {voice && !edited && voice.transcript && <div class="si-hint">Voice note + transcript will be included. Edit the text to use only your text.</div>}
          {voice && !voice.transcript && !edited && <div class="si-hint">Voice note will be included (no transcript in this browser).</div>}
        </div>
      </div>

      <footer class="si-composer-foot">
        {p.onBack ? (
          <button class="si-btn si-btn-ghost" onClick={p.onBack}>
            <IconArrow size={15} style={{ transform: 'rotate(-135deg)' }} /> Back
          </button>
        ) : (
          <button class="si-btn si-btn-ghost" onClick={p.onCancel}>
            Discard
          </button>
        )}
        <button class="si-btn si-btn-primary" disabled={!canSave} onClick={() => void save()}>
          Save issue <kbd>⌘↵</kbd>
        </button>
      </footer>
    </div>
  );
}

function Wave({ level }: { level: number }) {
  const bars = 18;
  return (
    <span class="si-wave" aria-hidden="true">
      {Array.from({ length: bars }, (_, i) => {
        const k = Math.sin((i / bars) * Math.PI) * 0.8 + 0.2;
        const jitter = 0.6 + Math.random() * 0.4;
        return <i key={i} style={{ height: `${Math.max(3, level * 26 * k * jitter)}px` }} />;
      })}
    </span>
  );
}
