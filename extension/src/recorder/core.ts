import { putBlob } from '../core/db';

/**
 * Shared clip recorder used by the Chrome offscreen document and the Firefox/fallback recorder window.
 * Mixes the captured tab/window audio with optional microphone narration.
 */
export interface ActiveRecording {
  stop(): Promise<{ videoBlobId: string; mime: string; durationMs: number; hasMic: boolean }>;
  cancel(): void;
  onEnded(cb: () => void): void;
}

export async function getMic(): Promise<MediaStream | null> {
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch {
    return null;
  }
}

export function startRecording(opts: {
  display: MediaStream;
  mic: MediaStream | null;
  sessionId: string;
  /** Play captured tab audio back to the user (tabCapture mutes the tab otherwise). */
  monitorTabAudio: boolean;
}): ActiveRecording {
  const { display, mic, sessionId } = opts;
  const ac = new AudioContext();
  const mixDest = ac.createMediaStreamDestination();
  let hasAudio = false;
  if (display.getAudioTracks().length) {
    const src = ac.createMediaStreamSource(new MediaStream(display.getAudioTracks()));
    src.connect(mixDest);
    if (opts.monitorTabAudio) src.connect(ac.destination);
    hasAudio = true;
  }
  if (mic?.getAudioTracks().length) {
    ac.createMediaStreamSource(mic).connect(mixDest);
    hasAudio = true;
  }
  const tracks = [...display.getVideoTracks(), ...(hasAudio ? mixDest.stream.getAudioTracks() : [])];
  const stream = new MediaStream(tracks);
  const mime =
    ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find((m) =>
      MediaRecorder.isTypeSupported(m),
    ) ?? '';
  const rec = new MediaRecorder(stream, {
    ...(mime ? { mimeType: mime } : {}),
    videoBitsPerSecond: 2_500_000,
  });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.start(1000);
  const started = performance.now();
  const endedCbs: (() => void)[] = [];
  display.getVideoTracks()[0]?.addEventListener('ended', () => endedCbs.forEach((cb) => cb()));

  const teardown = () => {
    display.getTracks().forEach((t) => t.stop());
    mic?.getTracks().forEach((t) => t.stop());
    void ac.close();
  };

  return {
    onEnded(cb) {
      endedCbs.push(cb);
    },
    cancel() {
      try {
        rec.stop();
      } catch {
        /* noop */
      }
      teardown();
    },
    stop() {
      return new Promise((resolve, reject) => {
        rec.onstop = async () => {
          teardown();
          try {
            const type = (rec.mimeType || mime || 'video/webm').split(';')[0]!;
            const blob = new Blob(chunks, { type });
            const videoBlobId = await putBlob(sessionId, blob);
            resolve({ videoBlobId, mime: type, durationMs: performance.now() - started, hasMic: Boolean(mic) });
          } catch (e) {
            reject(e);
          }
        };
        if (rec.state === 'inactive') rec.onstop?.(new Event('stop'));
        else rec.stop();
      });
    },
  };
}
