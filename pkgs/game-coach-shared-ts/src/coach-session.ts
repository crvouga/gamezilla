import {
  type CoachRemark,
  type CoachWords,
  isRegretted,
  type MoveVerdict,
} from '@pkgs/turn-game-shared-ts/game-coach';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import {
  type CoachMemory,
  NEW_CONVERSATION,
  NEW_MEMORY,
  recordRemark,
  remarkText,
  remembering,
  selectRemark,
  startingGame,
} from './coach-conversation';

export type CoachResponse = CoachWords & {
  readonly topic: string;
  readonly speech: ReturnType<typeof moveQuery> | null;
  readonly verdict: MoveVerdict | null;
};

export type MoveContext = {
  readonly side: GameSide;
  readonly turn: number;
  readonly ply: number;
  readonly viewerToMove: boolean;
  readonly verdicts: readonly MoveVerdict[];
  readonly dangers: readonly CoachRemark[];
  readonly foundHint: boolean;
};

export type CoachMemoryStore = {
  readonly read: () => CoachMemory;
  readonly write: (memory: CoachMemory) => void;
};

function moveQuery(
  context: MoveContext,
  topic: string,
  move: MoveVerdict | null
) {
  return {
    concept: 'movePlayed',
    topic,
    viewerToMove: context.viewerToMove && (!move || move.ply === context.ply),
    ownMove: move?.side === context.side,
    strong: move?.grade === 'great' || move?.grade === 'brilliant',
  } as const;
}

export class CoachSession {
  private conversation = NEW_CONVERSATION;
  private memory = NEW_MEMORY;
  private lastPly = 0;

  constructor(
    private readonly store: CoachMemoryStore,
    private readonly lines: {
      recovered: () => CoachRemark;
      foundHint: () => CoachRemark;
    }
  ) {}

  begin(game: string, greeting: CoachRemark | null): CoachResponse | null {
    this.conversation = NEW_CONVERSATION;
    this.lastPly = 0;
    this.memory = startingGame(this.store.read(), game);
    return greeting === null ? null : this.say(greeting, 0, null);
  }

  onMove(
    moment: MoveContext
  ): CoachResponse | 'nothing new' | 'nothing to say' {
    const fresh = moment.verdicts.filter(({ ply }) => ply > this.lastPly);
    const own = fresh.find(({ side }) => side === moment.side);
    this.lastPly = fresh.reduce(
      (most, { ply }) => Math.max(most, ply),
      this.lastPly
    );
    const remark = selectRemark(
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
    return this.say(remark, moment.turn, about ?? null, moment);
  }

  private encouragement(
    moment: MoveContext,
    own: MoveVerdict | undefined
  ): readonly CoachRemark[] {
    if (own === undefined || own.grade === 'forced' || isRegretted(own.grade))
      return [];
    if (moment.foundHint) return [this.lines.foundHint()];
    return this.conversation.last?.tone === 'critique'
      ? [this.lines.recovered()]
      : [];
  }

  private say(
    remark: CoachRemark,
    turn: number,
    verdict: MoveVerdict | null,
    context?: MoveContext
  ): CoachResponse {
    const message = remarkText(remark, this.memory, this.conversation);
    this.memory = remembering(this.memory, remark);
    this.store.write(this.memory);
    this.conversation = recordRemark(this.conversation, remark, turn);
    return {
      message,
      mood: remark.mood,
      topic: remark.topic,
      verdict,
      speech: context ? moveQuery(context, remark.topic, verdict) : null,
    };
  }
}
