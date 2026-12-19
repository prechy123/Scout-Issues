/** Voice note recorder used in the content script: MediaRecorder + (optional) Web Speech API. */

type SR = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};

export function speechSupported(): boolean {
  const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  return Boolean(w.SpeechRecognition ?? w.webkitSpeechRecognition);
}

export interface VoiceResult {
  blob: Blob;
  mime: string;
  transcript: string;
  durationMs: number;
}

export interface VoiceSession {
  stop(): Promise<VoiceResult>;
  cancel(): void;
  level(): number; // 0..1 input level for the waveform
}

export async function startVoice(opts: {
  speech: boolean;
  onTranscript: (finalText: string, interim: string) => void;
}): Promise<VoiceSession> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true },
  });
  const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'].find((m) =>
    MediaRecorder.isTypeSupported(m),
  ) ?? '';
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.start(250);
  const started = performance.now();

  // input level meter
  const ac = new AudioContext();
  const analyser = ac.createAnalyser();
  analyser.fftSize = 256;
  ac.createMediaStreamSource(stream).connect(analyser);
  const buf = new Uint8Array(analyser.frequencyBinCount);

  // speech-to-text
  let finalText = '';
  let sr: SR | null = null;
  let stopped = false; // no more restarts
  let frozen = false; // transcript is final; ignore late results
  if (opts.speech && speechSupported()) {
    const Ctor = ((window as unknown as Record<string, unknown>).SpeechRecognition ??
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition) as new () => SR;
    sr = new Ctor();
    sr.continuous = true;
    sr.interimResults = true;
    sr.lang = navigator.language || 'en-US';
    sr.onresult = (e) => {
      if (frozen) return;
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]!;
        if (r.isFinal) finalText += (finalText ? ' ' : '') + r[0].transcript.trim();
        else interim += r[0].transcript;
      }
      opts.onTranscript(finalText, interim.trim());
    };
    sr.onerror = () => {};
    // Chrome ends recognition after silence — restart while still recording
    sr.onend = () => {
      if (!stopped) {
        try {
          sr?.start();
        } catch {
          /* already started */
        }
      }
    };
    try {
      sr.start();
    } catch {
      sr = null;
    }
  }

  const releaseMedia = () => {
    stream.getTracks().forEach((t) => t.stop());
    void ac.close();
  };

  return {
    level() {
      analyser.getByteTimeDomainData(buf);
      let peak = 0;
      for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
      return Math.min(1, peak / 64);
    },
    cancel() {
      stopped = true;
      frozen = true;
      try {
        sr?.abort();
      } catch {
        /* noop */
      }
      try {
        rec.stop();
      } catch {
        /* noop */
      }
      releaseMedia();
    },
    stop() {
      return new Promise((resolve) => {
        stopped = true;
        let recDone = false;
        let srDone = !sr;
        let resolved = false;
        const maybeFinish = () => {
          if (resolved || !recDone || !srDone) return;
          resolved = true;
          // freeze the transcript *before* the composer records its "untouched" baseline,
          // so a late recognition result can never look like a user edit (which would drop the audio)
          frozen = true;
          if (sr) sr.onresult = null;
          releaseMedia();
          resolve({
            blob: new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' }),
            mime: rec.mimeType || mime || 'audio/webm',
            transcript: finalText.trim(),
            durationMs: performance.now() - started,
          });
        };
        if (sr) {
          // stop() flushes the last result, then fires `end`
          sr.onend = () => {
            srDone = true;
            maybeFinish();
          };
          try {
            sr.stop();
          } catch {
            srDone = true;
          }
          setTimeout(() => {
            srDone = true;
            maybeFinish();
          }, 1500);
        }
        rec.onstop = () => {
          recDone = true;
          maybeFinish();
        };
        if (rec.state === 'inactive') {
          recDone = true;
          maybeFinish();
        } else rec.stop();
      });
    },
  };
}
