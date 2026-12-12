import { t } from '@lingui/core/macro';
import type { CoachRemark } from '@pkgs/turn-game-shared-ts/game-coach';

function cheer(topic: string, lines: readonly string[]): CoachRemark {
  return {
    topic,
    tone: 'praise',
    mood: 'pleased',
    minimumTurns: 1,
    lines,
    once: true,
  };
}

function recovered(): CoachRemark {
  return cheer('recovered', [
    t`Back on track. Let's build on that move.`,
    t`Good answer. One slip doesn't decide a game.`,
    t`Good response. What might they try next?`,
    t`That was a steady reply.`,
  ]);
}

function foundHint(): CoachRemark {
  return cheer('found hint', [
    t`That's the one. You found it.`,
    t`Yes. That's the idea behind the hint.`,
    t`There it is. Well worked out.`,
  ]);
}

export const encouragement = { recovered, foundHint };
