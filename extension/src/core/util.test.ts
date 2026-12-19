import { describe, expect, it } from 'vitest';
import { blobToDataUrl, dataUrlToBlob, defaultZipName, formatDuration, slugify } from './util';

describe('util', () => {
  it('slugifies', () => {
    expect(slugify('Change “Sign in” button — now!')).toBe('change-sign-in-button-now');
    expect(slugify('   ')).toBe('untitled');
    expect(slugify('Ünïcödé Café')).toBe('unicode-cafe');
  });
  it('builds default zip names', () => {
    expect(defaultZipName('www.Example.com', new Date('2026-12-19T10:00:00Z'))).toBe('scoutissues-example-com-2026-12-19');
  });
  it('formats durations', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(65_400)).toBe('1:05');
  });
  it('round-trips data URLs', async () => {
    const b = dataUrlToBlob('data:text/plain;base64,aGVsbG8=');
    expect(b.type).toBe('text/plain');
    expect(await b.text()).toBe('hello');
    expect(await blobToDataUrl(b)).toBe('data:text/plain;base64,aGVsbG8=');
  });
});
