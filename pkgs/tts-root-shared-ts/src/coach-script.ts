import { normalizeTextForTts } from './normalize-text-for-tts';

export const coachScript = {
  start: "Let's play.",
  finish: 'Good game.',
  strong: 'Nice find.',
  danger: 'Watch for a threat here.',
  review: "Let's look at this move.",
  puzzle: 'You found it.',
  retry: 'Take another look.',
  lesson: 'Nicely done.',
  course: 'You finished the course.',
} as const;

export type CoachCue = keyof typeof coachScript;

export function coachRecordings() {
  return new Set(Object.values(coachScript).map(normalizeTextForTts));
}
