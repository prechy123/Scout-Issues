import type { Rect, Shape } from '../core/types';
import { drawShape } from '../annotate/geometry';

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load image'));
    img.src = src;
  });
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const ctx = c.getContext('2d')!;
  return { c, ctx };
}

/** Screenshot + annotation shapes. `viewportWidth` is in CSS px. */
export async function composite(frame: string, shapes: Shape[], viewportWidth: number): Promise<string> {
  const img = await loadImage(frame);
  const scale = img.naturalWidth / viewportWidth;
  const { c, ctx } = canvas(img.naturalWidth, img.naturalHeight);
  ctx.drawImage(img, 0, 0);
  for (const s of shapes) drawShape(ctx, s, scale);
  return c.toDataURL('image/jpeg', 0.9);
}

/** Crop a CSS-px rect from a (possibly annotated) screenshot. */
export async function crop(frame: string, rect: Rect, viewportWidth: number): Promise<string> {
  const img = await loadImage(frame);
  const scale = img.naturalWidth / viewportWidth;
  const { c, ctx } = canvas(rect.width * scale, rect.height * scale);
  ctx.drawImage(img, rect.x * scale, rect.y * scale, rect.width * scale, rect.height * scale, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}

export async function thumbnail(src: string, maxW = 320, maxH = 200): Promise<string> {
  const img = await loadImage(src);
  const k = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight);
  const { c, ctx } = canvas(img.naturalWidth * k, img.naturalHeight * k);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.8);
}
