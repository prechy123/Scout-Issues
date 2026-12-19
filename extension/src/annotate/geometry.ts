import type { Rect, Shape } from '../core/types';

export const STROKE = '#E63926';
export const STROKE_WIDTH = 4;
export const TEXT_FONT = '700 15px "Inter", "Helvetica Neue", Helvetica, Arial, sans-serif';
const TEXT_PAD_X = 8;
const TEXT_H = 26;

export function textWidth(text: string): number {
  // approximate when no canvas is available (tests)
  return Math.max(24, text.length * 8.4) + TEXT_PAD_X * 2;
}

export function shapeBBox(s: Shape, measure: (t: string) => number = textWidth): Rect {
  switch (s.kind) {
    case 'pen': {
      const xs = s.points.map((p) => p[0]);
      const ys = s.points.map((p) => p[1]);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
    }
    case 'rect': {
      const x = Math.min(s.x, s.x + s.w);
      const y = Math.min(s.y, s.y + s.h);
      return { x, y, width: Math.abs(s.w), height: Math.abs(s.h) };
    }
    case 'arrow': {
      const x = Math.min(s.x1, s.x2);
      const y = Math.min(s.y1, s.y2);
      return { x, y, width: Math.abs(s.x2 - s.x1), height: Math.abs(s.y2 - s.y1) };
    }
    case 'text':
      return { x: s.x, y: s.y - TEXT_H / 2, width: measure(s.text), height: TEXT_H };
  }
}

export function unionRect(rects: Rect[]): Rect | null {
  if (!rects.length) return null;
  const x1 = Math.min(...rects.map((r) => r.x));
  const y1 = Math.min(...rects.map((r) => r.y));
  const x2 = Math.max(...rects.map((r) => r.x + r.width));
  const y2 = Math.max(...rects.map((r) => r.y + r.height));
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

export function shapesBBox(shapes: Shape[], measure?: (t: string) => number): Rect | null {
  return unionRect(shapes.map((s) => shapeBBox(s, measure)));
}

/**
 * The area that identifies *what* the reviewer pointed at (used to find DOM elements).
 * Circles/boxes win; otherwise arrow tips; text notes never count. Falls back to everything.
 */
export function targetRect(shapes: Shape[], measure?: (t: string) => number): Rect | null {
  const enclosing = shapes.filter((s) => s.kind === 'rect' || s.kind === 'pen');
  if (enclosing.length) return unionRect(enclosing.map((s) => shapeBBox(s, measure)));
  const tips = shapes.flatMap((s) => (s.kind === 'arrow' ? [{ x: s.x2 - 12, y: s.y2 - 12, width: 24, height: 24 }] : []));
  if (tips.length) return unionRect(tips);
  return shapesBBox(shapes, measure);
}

/** Pad a rect and clamp it to the viewport. */
export function padRect(r: Rect, pad: number, bounds: { width: number; height: number }): Rect {
  const x = Math.max(0, r.x - pad);
  const y = Math.max(0, r.y - pad);
  const x2 = Math.min(bounds.width, r.x + r.width + pad);
  const y2 = Math.min(bounds.height, r.y + r.height + pad);
  return { x, y, width: Math.max(1, x2 - x), height: Math.max(1, y2 - y) };
}

/** Is a pen stroke a closed-ish loop (a "circle")? Used for subtle UI hints. */
export function isLoop(points: [number, number][]): boolean {
  if (points.length < 8) return false;
  const [a, b] = [points[0]!, points[points.length - 1]!];
  const bb = shapeBBox({ kind: 'pen', points });
  const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
  return d < Math.max(bb.width, bb.height) * 0.35;
}

/** Draw a shape onto a 2D context. `scale` maps CSS px → canvas px. */
export function drawShape(ctx: CanvasRenderingContext2D, s: Shape, scale = 1, color = STROKE) {
  ctx.save();
  ctx.scale(scale, scale);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = STROKE_WIDTH;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  switch (s.kind) {
    case 'pen': {
      const pts = s.points;
      if (pts.length < 2) {
        const p = pts[0];
        if (p) {
          ctx.beginPath();
          ctx.arc(p[0], p[1], STROKE_WIDTH / 2, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      ctx.beginPath();
      ctx.moveTo(pts[0]![0], pts[0]![1]);
      for (let i = 1; i < pts.length - 1; i++) {
        const [x, y] = pts[i]!;
        const [nx, ny] = pts[i + 1]!;
        ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
      }
      const last = pts[pts.length - 1]!;
      ctx.lineTo(last[0], last[1]);
      ctx.stroke();
      break;
    }
    case 'rect': {
      ctx.beginPath();
      const r = shapeBBox(s);
      ctx.roundRect(r.x, r.y, r.width, r.height, 6);
      ctx.stroke();
      break;
    }
    case 'arrow': {
      const { x1, y1, x2, y2 } = s;
      const ang = Math.atan2(y2 - y1, x2 - x1);
      const head = 16;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2 - Math.cos(ang) * 6, y2 - Math.sin(ang) * 6);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - head * Math.cos(ang - Math.PI / 7), y2 - head * Math.sin(ang - Math.PI / 7));
      ctx.lineTo(x2 - head * Math.cos(ang + Math.PI / 7), y2 - head * Math.sin(ang + Math.PI / 7));
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'text': {
      ctx.font = TEXT_FONT;
      const w = ctx.measureText(s.text).width + TEXT_PAD_X * 2;
      ctx.beginPath();
      ctx.roundRect(s.x, s.y - TEXT_H / 2, w, TEXT_H, TEXT_H / 2);
      ctx.fill();
      ctx.fillStyle = '#F7F5F0';
      ctx.textBaseline = 'middle';
      ctx.fillText(s.text, s.x + TEXT_PAD_X, s.y + 1);
      break;
    }
  }
  ctx.restore();
}

export function canvasTextMeasure(): (t: string) => number {
  const c = document.createElement('canvas').getContext('2d');
  if (!c) return textWidth;
  c.font = TEXT_FONT;
  return (t) => c.measureText(t).width + TEXT_PAD_X * 2;
}
