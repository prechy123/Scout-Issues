import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { browser } from 'wxt/browser';
import '@/src/ui/page.css';
import './style.css';
import { getSettings, patchSettings } from '@/src/core/settings';
import type { Settings } from '@/src/core/types';
import { useToast } from '@/src/ui/hooks';
import { Wordmark } from '@/src/ui/Logo';
import { IconCheck, IconCircle, IconFolder, IconMic, IconPointer, IconRecord } from '@/src/ui/icons';
import { sendBg } from '@/src/core/messages';

const IS_FIREFOX = import.meta.env.FIREFOX;

function App() {
  const [s, setS] = useState<Settings | null>(null);
  const [mic, setMic] = useState<'unknown' | 'granted' | 'denied' | 'prompt'>('unknown');
  const [toast, show] = useToast();

  useEffect(() => {
    void getSettings().then(setS);
    navigator.permissions
      ?.query({ name: 'microphone' as PermissionName })
      .then((p) => {
        setMic(p.state as typeof mic);
        p.onchange = () => setMic(p.state as typeof mic);
      })
      .catch(() => setMic('prompt'));
  }, []);

  if (!s) return null;

  const update = async (patch: Partial<Settings>) => {
    setS(await patchSettings(patch));
    show('Saved');
  };

  const askMic = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      setMic('granted');
      show('Microphone enabled for clip narration');
    } catch {
      setMic('denied');
    }
  };

  return (
    <div class="opt">
      <header class="opt-top">
        <Wordmark size={22} />
        <button class="btn btn-sm" onClick={() => void sendBg('open:library')}>
          <IconFolder size={16} /> Library
        </button>
      </header>

      <section class="hero">
        <h1>
          Circle it<span class="dot">.</span>
          <br />
          Say it<span class="dot">.</span>
          <br />
          Ship it<span class="dot">.</span>
        </h1>
        <p class="lead">
          Review any website, mark what needs to change, and hand your developer (or their AI) one tidy zip with
          screenshots, clips, voice notes and all the technical details.
        </p>
      </section>

      <section class="steps">
        <Step n={1} title="Start" icon={<IconCircle size={22} />}>
          Open a site, click the ScoutIssues icon, then <b>Start reviewing</b>. A dock appears on the right edge.
        </Step>
        <Step n={2} title="Mark & explain" icon={<IconPointer size={22} />}>
          Circle or pick anything. Type or <b>say</b> what should change. Record a <b>clip</b> for broken flows.
        </Step>
        <Step n={3} title="Finish" icon={<IconCheck size={22} />}>
          Check your list, remove what you don't need, name the zip. It's downloaded and kept in your Library.
        </Step>
      </section>

      <section class="card settings">
        <h2>Settings</h2>
        <label class="field">
          <span>Your name (added to every export)</span>
          <input class="input" value={s.reviewerName} placeholder="e.g. Ada (Design)" onChange={(e) => void update({ reviewerName: e.currentTarget.value.trim() })} />
        </label>

        <label class="toggle">
          <input type="checkbox" checked={s.maskInputs} onChange={(e) => void update({ maskInputs: e.currentTarget.checked })} />
          <span>
            <b>Blur typed fields</b>
            <br />
            <span class="muted">Passwords, inputs and text areas are blurred in screenshots and recordings. Typed values are never recorded either way.</span>
          </span>
        </label>

        <label class="toggle">
          <input type="checkbox" checked={s.speechToText} onChange={(e) => void update({ speechToText: e.currentTarget.checked })} />
          <span>
            <b>Turn voice notes into text</b>
            <br />
            <span class="muted">
              {IS_FIREFOX
                ? "Firefox doesn't have built-in speech-to-text yet, so voice notes are saved as audio."
                : "Uses your browser's built-in speech recognition. In Chrome the audio is processed by Google's speech service."}{' '}
              If you edit the transcript, your text replaces the voice note.
            </span>
          </span>
        </label>

        <div class="mic-row">
          <div>
            <b>
              <IconMic size={15} /> Microphone for clip narration
            </b>
            <br />
            <span class="muted">Lets you talk over screen recordings. Voice notes in the issue form ask the website for mic access separately.</span>
          </div>
          {mic === 'granted' ? (
            <span class="tag ok">
              <IconCheck size={12} /> Enabled
            </span>
          ) : (
            <button class="btn btn-sm" onClick={() => void askMic()}>
              {mic === 'denied' ? 'Blocked. Try again' : 'Allow microphone'}
            </button>
          )}
        </div>
      </section>

      <section class="card shortcuts">
        <h2>Shortcuts</h2>
        <ul>
          <li>
            <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd> Circle an issue
          </li>
          <li>
            <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>P</kbd> Pick an element
          </li>
          <li>
            <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>R</kbd> Start / stop a clip <IconRecord size={13} />
          </li>
          <li>
            <kbd>D</kbd> <kbd>B</kbd> <kbd>A</kbd> <kbd>T</kbd> Draw, box, arrow, text while marking · <kbd>Enter</kbd> continue · <kbd>Esc</kbd> cancel
          </li>
          <li>
            <kbd>⌘/Ctrl</kbd>+<kbd>Enter</kbd> Save issue
          </li>
        </ul>
      </section>

      {!s.onboarded && (
        <div class="opt-cta">
          <button
            class="btn btn-primary btn-lg"
            onClick={async () => {
              await patchSettings({ onboarded: true });
              setS({ ...s, onboarded: true });
              show("You're all set. Open any website and click the ScoutIssues icon.", 5000);
            }}
          >
            <IconCheck /> I'm ready
          </button>
        </div>
      )}

      <footer class="opt-foot muted">
        ScoutIssues {browser.runtime.getManifest().version} · Open source (MIT) ·{' '}
        <a href="https://github.com/prechy123/Scout-Issues" target="_blank" rel="noreferrer">
          GitHub
        </a>{' '}
        · Everything stays on your device.
      </footer>
      {toast && <div class="toast">{toast}</div>}
    </div>
  );
}

function Step({ n, title, icon, children }: { n: number; title: string; icon: preact.ComponentChildren; children: preact.ComponentChildren }) {
  return (
    <article class="step">
      <div class="step-n">{n}</div>
      <div class="step-icon">{icon}</div>
      <h3>{title}</h3>
      <p>{children}</p>
    </article>
  );
}

render(<App />, document.getElementById('app')!);
