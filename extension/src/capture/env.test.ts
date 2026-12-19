import { describe, expect, it } from 'vitest';
import { parseUserAgent } from './env';

describe('parseUserAgent', () => {
  it('chrome on mac', () => {
    const r = parseUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36');
    expect(r.browser).toEqual({ name: 'Chrome', version: '146.0.0.0' });
    expect(r.os).toEqual({ name: 'macOS', version: '10.15.7' });
  });
  it('firefox on windows', () => {
    const r = parseUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0');
    expect(r.browser.name).toBe('Firefox');
    expect(r.os.name).toBe('Windows');
  });
  it('edge', () => {
    expect(parseUserAgent('Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Safari/537.36 Edg/140.0.1').browser.name).toBe('Edge');
  });
});
