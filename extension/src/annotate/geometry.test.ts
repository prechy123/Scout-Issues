import { describe, expect, it } from 'vitest';
import { isLoop, padRect, shapeBBox, shapesBBox } from './geometry';

describe('geometry', () => {
  it('computes pen bbox', () => {
    expect(shapeBBox({ kind: 'pen', points: [[10, 20], [30, 5], [25, 40]] })).toEqual({ x: 10, y: 5, width: 20, height: 35 });
  });
  it('normalizes rects drawn right-to-left / bottom-to-top', () => {
    expect(shapeBBox({ kind: 'rect', x: 100, y: 100, w: -40, h: -20 })).toEqual({ x: 60, y: 80, width: 40, height: 20 });
  });
  it('unions shapes', () => {
    const r = shapesBBox([
      { kind: 'arrow', x1: 0, y1: 0, x2: 10, y2: 10 },
      { kind: 'rect', x: 50, y: 50, w: 10, h: 10 },
    ]);
    expect(r).toEqual({ x: 0, y: 0, width: 60, height: 60 });
    expect(shapesBBox([])).toBeNull();
  });
  it('pads and clamps to viewport', () => {
    expect(padRect({ x: 5, y: 5, width: 10, height: 10 }, 20, { width: 30, height: 1000 })).toEqual({ x: 0, y: 0, width: 30, height: 35 });
  });
  it('detects loops', () => {
    const circle: [number, number][] = Array.from({ length: 24 }, (_, i) => [50 + 40 * Math.cos((i / 24) * Math.PI * 2), 50 + 40 * Math.sin((i / 24) * Math.PI * 2)]);
    expect(isLoop(circle)).toBe(true);
    expect(isLoop([[0, 0], [10, 10], [20, 20], [30, 30], [40, 40], [50, 50], [60, 60], [70, 70]])).toBe(false);
  });
});

import { targetRect } from './geometry';
describe('targetRect', () => {
  it('ignores notes and arrows when something is boxed or circled', () => {
    const r = targetRect([
      { kind: 'rect', x: 100, y: 100, w: 50, h: 20 },
      { kind: 'arrow', x1: 400, y1: 300, x2: 160, y2: 115 },
      { kind: 'text', x: 400, y: 300, text: 'Make this bigger' },
    ]);
    expect(r).toEqual({ x: 100, y: 100, width: 50, height: 20 });
  });
  it('uses the arrow tip when only an arrow is drawn', () => {
    expect(targetRect([{ kind: 'arrow', x1: 0, y1: 0, x2: 200, y2: 100 }])).toEqual({ x: 188, y: 88, width: 24, height: 24 });
  });
  it('falls back to all shapes (e.g. text only)', () => {
    expect(targetRect([{ kind: 'text', x: 10, y: 50, text: 'hi' }])).not.toBeNull();
    expect(targetRect([])).toBeNull();
  });
});
