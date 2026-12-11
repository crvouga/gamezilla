import { speakNotation } from './speak-notation';

export function normalizeTextForTts(text: string): string {
  return speakNotation(text)
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\u2026/g, '...')
    .replace(/  +/g, ' ')
    .trim();
}
