import { sendBg } from '@/src/core/messages';
import { disableMask, enableMask, nextFrame } from '@/src/capture/masking';
import { loadImage } from '@/src/capture/image';
import { bus } from './bus';

/** Screenshot the visible viewport without our UI, with typed fields blurred if enabled. */
export async function captureScreen(): Promise<string> {
  const mask = bus.state?.settings.maskInputs ?? true;
  bus.setHidden(true);
  if (mask) enableMask();
  // Wait until a frame *without* our UI has actually been presented. Busy pages (marquees,
  // videos) can keep the compositor a few frames behind style changes.
  await nextFrame();
  await new Promise((r) => setTimeout(r, 120));
  await nextFrame();
  try {
    return await sendBg('capture:visible', { format: 'png' });
  } finally {
    if (mask) disableMask();
    bus.setHidden(false);
  }
}

export async function toJpeg(dataUrl: string, quality = 0.88): Promise<string> {
  const img = await loadImage(dataUrl);
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  c.getContext('2d')!.drawImage(img, 0, 0);
  return c.toDataURL('image/jpeg', quality);
}

export function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });
}
