import type { DescriptionSource } from '../core/types';

export interface VoiceState {
  /** Current text in the description box. */
  text: string;
  /** Text in the box right after the last voice recording finished (null if never recorded). */
  baseline: string | null;
  /** Raw speech-to-text output (empty when unavailable, e.g. Firefox). */
  transcript: string;
  hasAudio: boolean;
}

/** True once the reviewer has changed the text that voice produced. */
export function isEdited(s: VoiceState): boolean {
  return s.hasAudio && s.baseline !== null && s.text.trim() !== s.baseline.trim();
}

/**
 * The ScoutIssues voice rule:
 *  - voice note + untouched transcript  → keep audio, source = transcript
 *  - voice note, no transcript, no text → keep audio, source = audio
 *  - transcript/text edited by reviewer → drop audio, text is the only source of truth
 *  - no voice at all                    → typed
 */
export function resolveDescription(s: VoiceState): {
  description: string;
  source: DescriptionSource;
  keepAudio: boolean;
  transcript?: string;
} {
  const text = s.text.trim();
  if (!s.hasAudio) return { description: text, source: 'typed', keepAudio: false };
  if (isEdited(s)) return { description: text, source: 'typed', keepAudio: false };
  if (s.transcript.trim()) return { description: text, source: 'transcript', keepAudio: true, transcript: s.transcript.trim() };
  return { description: text, source: 'audio', keepAudio: true };
}
