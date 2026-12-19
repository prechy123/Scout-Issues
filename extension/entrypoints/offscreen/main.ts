// Chrome-only: records the reviewed tab via tabCapture (no picker, survives navigation).
import { browser } from 'wxt/browser';
import { sendBg, type RecorderEvents } from '@/src/core/messages';
import { getMic, startRecording, type ActiveRecording } from '@/src/recorder/core';

let active: ActiveRecording | null = null;

async function start(p: RecorderEvents['recorder:start']) {
  try {
    const display = await navigator.mediaDevices.getUserMedia({
      audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: p.streamId } },
      video: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: p.streamId, maxFrameRate: 30 } },
    } as unknown as MediaStreamConstraints);
    const mic = p.withMic ? await getMic() : null;
    active = startRecording({ display, mic, sessionId: p.sessionId, monitorTabAudio: true });
    active.onEnded(() => void stop());
    await sendBg('rec:started', { mode: 'offscreen' });
  } catch (e) {
    await sendBg('rec:finished', { error: `Could not start recording: ${e instanceof Error ? e.message : String(e)}` });
  }
}

async function stop() {
  const rec = active;
  active = null;
  if (!rec) return;
  try {
    await sendBg('rec:finished', await rec.stop());
  } catch (e) {
    await sendBg('rec:finished', { error: String(e) });
  }
}

browser.runtime.onMessage.addListener((msg: { type: keyof RecorderEvents; payload: unknown; target?: string }) => {
  if (msg?.target !== 'recorder') return;
  if (msg.type === 'recorder:start') void start(msg.payload as RecorderEvents['recorder:start']);
  if (msg.type === 'recorder:stop') void stop();
  if (msg.type === 'recorder:cancel') {
    active?.cancel();
    active = null;
  }
});
