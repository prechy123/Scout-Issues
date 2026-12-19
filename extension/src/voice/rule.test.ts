import { describe, expect, it } from 'vitest';
import { isEdited, resolveDescription } from './rule';

describe('voice rule', () => {
  it('typed only', () => {
    expect(resolveDescription({ text: ' Make it red ', baseline: null, transcript: '', hasAudio: false })).toEqual({
      description: 'Make it red',
      source: 'typed',
      keepAudio: false,
    });
  });
  it('untouched transcript keeps audio', () => {
    const r = resolveDescription({ text: 'make the button bigger', baseline: 'make the button bigger', transcript: 'make the button bigger', hasAudio: true });
    expect(r).toMatchObject({ source: 'transcript', keepAudio: true, transcript: 'make the button bigger' });
  });
  it('edited transcript drops audio — text becomes the only truth', () => {
    const s = { text: 'Make the button full width', baseline: 'make the button bigger', transcript: 'make the button bigger', hasAudio: true };
    expect(isEdited(s)).toBe(true);
    expect(resolveDescription(s)).toEqual({ description: 'Make the button full width', source: 'typed', keepAudio: false });
  });
  it('whitespace-only edits do not count', () => {
    expect(isEdited({ text: 'hello  ', baseline: 'hello', transcript: 'hello', hasAudio: true })).toBe(false);
  });
  it('audio only (no speech-to-text, e.g. Firefox)', () => {
    expect(resolveDescription({ text: '', baseline: '', transcript: '', hasAudio: true })).toEqual({ description: '', source: 'audio', keepAudio: true });
  });
  it('typing after an audio-only note replaces it', () => {
    expect(resolveDescription({ text: 'Logo is blurry', baseline: '', transcript: '', hasAudio: true })).toMatchObject({ source: 'typed', keepAudio: false });
  });
});
