import { describe, expect, it } from 'vitest';
import { fit, jpegInfo, measure, winAnsi, wrap } from './pdf';

describe('pdf text', () => {
  it('encodes to WinAnsi with sensible fallbacks', () => {
    expect(winAnsi('Café “quotes” – ok…')).toBe('Café \x93quotes\x94 \x96 ok\x85');
    expect(winAnsi('Price ₦360,000 → now')).toBe('Price NGN 360,000 -> now');
    expect(winAnsi('Nice 😂👍🏽 work')).toBe('Nice  work');
    expect(winAnsi('Ọjọ́ dáadáa')).toBe('Ojo dáadáa');
    expect(winAnsi('你好')).toBe('??');
  });

  it('measures with Helvetica metrics', () => {
    expect(measure('Hello', 'R', 10)).toBeCloseTo(22.78, 1);
    expect(measure('Hello', 'B', 10)).toBeGreaterThan(measure('Hello', 'R', 10));
    expect(measure('abc', 'M', 10)).toBe(18);
  });

  it('wraps words, keeps newlines and breaks very long words', () => {
    const lines = wrap('one two three four five six\nseven', 'R', 10, 60);
    expect(lines.length).toBeGreaterThan(2);
    expect(lines.at(-1)).toBe('seven');
    for (const l of wrap('x'.repeat(200), 'R', 10, 100)) expect(measure(l, 'R', 10)).toBeLessThanOrEqual(100);
  });

  it('fits text with an ellipsis', () => {
    const s = fit(winAnsi('A very long issue title that will not fit'), 'R', 10, 80);
    expect(s.endsWith('\x85')).toBe(true);
    expect(measure(s, 'R', 10)).toBeLessThanOrEqual(80);
  });

  it('reads JPEG dimensions', () => {
    expect(jpegInfo(new Uint8Array([1, 2, 3]))).toBeUndefined();
  });
});
