// Recorder window: used on Firefox (no tabCapture) and as a Chrome fallback.
import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { browser } from 'wxt/browser';
import '@/src/ui/page.css';
import './style.css';
import { sendBg, type RecorderEvents } from '@/src/core/messages';
import { getMic, startRecording, type ActiveRecording } from '@/src/recorder/core';
import { LogoMark } from '@/src/ui/Logo';
import { IconMic, IconRecord, IconStop } from '@/src/ui/icons';
import { formatDuration } from '@/src/core/util';

const params = new URLSearchParams(location.search);
const sessionId = params.get('session') ?? '';

function App() {
  const [phase, setPhase] = useState<'ready' | 'recording' | 'saving' | 'error'>('ready');
  const [error, setError] = useState('');
  const [withMic, setWithMic] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const rec = useRef<ActiveRecording | null>(null);
  const started = useRef(0);

  useEffect(() => {
    if (phase !== 'recording') return;
    const t = setInterval(() => setElapsed(Date.now() - started.current), 250);
    return () => clearInterval(t);
  }, [phase]);

  const stop = async () => {
    const r = rec.current;
    rec.current = null;
    if (!r) return;
    setPhase('saving');
    try {
      await sendBg('rec:finished', await r.stop());
    } catch (e) {
      await sendBg('rec:finished', { error: String(e) });
    }
    window.close();
  };

  useEffect(() => {
    const onMsg = (msg: { type: keyof RecorderEvents; target?: string }) => {
      if (msg?.target !== 'recorder') return;
      if (msg.type === 'recorder:stop') void stop();
      if (msg.type === 'recorder:cancel') {
        rec.current?.cancel();
        rec.current = null;
        window.close();
      }
    };
    browser.runtime.onMessage.addListener(onMsg);
    return () => browser.runtime.onMessage.removeListener(onMsg);
  }, []);

  const start = async () => {
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30, displaySurface: 'browser' } as MediaTrackConstraints,
        audio: true,
        // Chrome-only hints, ignored elsewhere
        selfBrowserSurface: 'exclude',
        preferCurrentTab: false,
      } as DisplayMediaStreamOptions);
      const mic = withMic ? await getMic() : null;
      const r = startRecording({ display, mic, sessionId, monitorTabAudio: false });
      r.onEnded(() => void stop());
      rec.current = r;
      started.current = Date.now();
      setPhase('recording');
      await sendBg('rec:started', { mode: 'window' });
    } catch (e) {
      setError(e instanceof Error && e.name === 'NotAllowedError' ? 'Screen sharing was cancelled.' : String(e));
      setPhase('error');
    }
  };

  return (
    <main class="rec">
      <header>
        <LogoMark size={26} />
        <b>Record a clip</b>
      </header>
      {phase === 'ready' && (
        <>
          <p>
            Pick the <b>tab</b> (or window) of the site you're reviewing. Then go through the flow and press <b>Stop</b> on the dock
            when done.
          </p>
          <label class="toggle">
            <input type="checkbox" checked={withMic} onChange={(e) => setWithMic(e.currentTarget.checked)} />
            <span>
              <IconMic size={14} /> Narrate with microphone
            </span>
          </label>
          <button class="btn btn-primary btn-lg" onClick={start} autoFocus>
            <IconRecord /> Choose & start recording
          </button>
          <button class="btn btn-ghost btn-sm" onClick={() => void sendBg('rec:cancel').then(() => window.close())}>
            Cancel
          </button>
          {!import.meta.env.FIREFOX && (
            <p class="muted tip">
              Tip: press <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>R</kbd> on the page to record the tab directly, without this window.
            </p>
          )}
        </>
      )}
      {phase === 'recording' && (
        <>
          <div class="live">
            <span class="pulse" /> Recording <span class="mono">{formatDuration(elapsed)}</span>
          </div>
          <p class="muted">You can leave this window open and switch back to the site.</p>
          <button class="btn btn-dark btn-lg" onClick={stop}>
            <IconStop /> Stop recording
          </button>
        </>
      )}
      {phase === 'saving' && (
        <div class="live">
          <span class="spinner" /> Saving clip…
        </div>
      )}
      {phase === 'error' && (
        <>
          <p class="err">{error}</p>
          <button class="btn btn-primary" onClick={() => setPhase('ready')}>
            Try again
          </button>
          <button class="btn btn-ghost btn-sm" onClick={() => void sendBg('rec:cancel').then(() => window.close())}>
            Cancel
          </button>
        </>
      )}
    </main>
  );
}

render(<App />, document.getElementById('app')!);
