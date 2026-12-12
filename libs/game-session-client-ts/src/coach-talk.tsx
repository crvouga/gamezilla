import { t } from '@lingui/core/macro';
import {
  afterSaying,
  type CoachMemory,
  inWords,
  NEW_CONVERSATION,
  NEW_MEMORY,
  remembering,
  startingGame,
  worthSaying,
} from '@pkgs/turn-game-shared-ts/coach-conversation';
import {
  type CoachRemark,
  type CoachWords,
  isRegretted,
  type MoveVerdict,
} from '@pkgs/turn-game-shared-ts/game-coach';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';

export type CoachSaid = CoachWords & {
  readonly topic: string;
  readonly verdict: MoveVerdict | null;
};

export type CoachMoment = {
  readonly side: GameSide;
  readonly turn: number;
  readonly verdicts: readonly MoveVerdict[];
  readonly dangers: readonly CoachRemark[];
  readonly foundHint: boolean;
};

export type CoachMemoryStore = {
  readonly read: () => CoachMemory;
  readonly write: (memory: CoachMemory) => void;
};

function cheer(topic: string, lines: readonly string[]): CoachRemark {
  return {
    topic,
    tone: 'praise',
    mood: 'pleased',
    patience: 1,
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

export class CoachTalk {
  private conversation = NEW_CONVERSATION;
  private memory = NEW_MEMORY;
  private heard = 0;

  constructor(private readonly store: CoachMemoryStore) {}

  begin(game: string, greeting: CoachRemark | null): CoachSaid | null {
    this.conversation = NEW_CONVERSATION;
    this.heard = 0;
    this.memory = startingGame(this.store.read(), game);
    return greeting === null ? null : this.say(greeting, 0, null);
  }

  judged(moment: CoachMoment): CoachSaid | 'nothing new' | 'nothing to say' {
    const fresh = moment.verdicts.filter(({ ply }) => ply > this.heard);
    const own = fresh.find(({ side }) => side === moment.side);
    this.heard = fresh.reduce(
      (most, { ply }) => Math.max(most, ply),
      this.heard
    );
    const remark = worthSaying(
      [
        ...moment.dangers,
        ...fresh.toReversed().flatMap(({ remarks }) => remarks),
        ...this.encouragement(moment, own),
      ],
      this.conversation,
      moment.turn
    );
    if (remark === null)
      return own === undefined ? 'nothing new' : 'nothing to say';
    const about = fresh.find(({ remarks }) => remarks.includes(remark));
    return this.say(remark, moment.turn, about ?? null);
  }

  private encouragement(
    moment: CoachMoment,
    own: MoveVerdict | undefined
  ): readonly CoachRemark[] {
    if (own === undefined || own.grade === 'forced' || isRegretted(own.grade))
      return [];
    if (moment.foundHint) return [foundHint()];
    return this.conversation.last?.tone === 'critique' ? [recovered()] : [];
  }

  private say(
    remark: CoachRemark,
    turn: number,
    verdict: MoveVerdict | null
  ): CoachSaid {
    const { message } = inWords(remark, this.memory, this.conversation);
    this.memory = remembering(this.memory, remark);
    this.store.write(this.memory);
    this.conversation = afterSaying(this.conversation, remark, turn);
    return { message, mood: remark.mood, topic: remark.topic, verdict };
  }
}
