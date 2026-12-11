import { t } from '@lingui/core/macro';
import type { ChessVerdict } from '@pkgs/chess-coach-shared-ts/game-review';
import {
  type CoachMood,
  isRegretted,
  type MoveGrade,
} from '@pkgs/turn-game-shared-ts/game-coach';
import {
  firstTold,
  type Lines,
  Phrasebook,
  pieceName,
} from './chess-coach-names';
import { faultTold, gainTold, ideaTold } from './chess-move-lines';
import { openingIdea } from './chess-opening-lines';

type PlainGrade = Exclude<MoveGrade, 'brilliant'>;

function plainLines(grade: PlainGrade): Lines {
  const lines: Readonly<Record<PlainGrade, () => Lines>> = {
    great: () => [
      t`The standout move here. Nothing else I tried came close.`,
      t`A great find. The other moves were much weaker.`,
    ],
    best: () => [
      t`My choice too.`,
      t`The best move I can find here.`,
      t`Hard to improve on that.`,
      t`Exactly the right idea.`,
    ],
    excellent: () => [
      t`A strong move.`,
      t`Very close to the best.`,
      t`Well judged.`,
      t`That makes the position better.`,
    ],
    good: () => [
      t`A steady move.`,
      t`Nothing wrong with that.`,
      t`Solid enough.`,
      t`A useful move.`,
    ],
    book: () => [
      t`A well-known move.`,
      t`Still following theory.`,
      t`Many games have gone this way.`,
    ],
    forced: () => [t`The only legal move.`, t`No choice there.`],
    inaccuracy: () => [
      t`Playable, but there was more to be had.`,
      t`A little passive.`,
      t`Fine, though the position asked for more.`,
    ],
    mistake: () => [
      t`This makes life harder.`,
      t`This hands over the initiative.`,
    ],
    miss: () => [
      t`There was a chance to punish the last move, and this lets it go.`,
      t`The door was open here, and it closes again.`,
    ],
    blunder: () => [t`This changes the game.`, t`A big turning point.`],
  };
  return lines[grade]();
}

function swingLine(verdict: ChessVerdict): string | null {
  const { shareBefore, shareAfter } = verdict;
  if (shareBefore >= 0.65 && shareAfter < 0.45)
    return t`That lets a winning position slip away.`;
  if (shareBefore >= 0.65) return t`That gives back part of the lead.`;
  return shareBefore >= 0.45 && shareAfter < 0.35
    ? t`That turns a level game into a difficult one.`
    : null;
}

const MOOD: Readonly<Record<MoveGrade, CoachMood>> = {
  brilliant: 'delighted',
  great: 'delighted',
  best: 'pleased',
  excellent: 'pleased',
  good: 'calm',
  book: 'calm',
  forced: 'calm',
  inaccuracy: 'curious',
  mistake: 'concerned',
  miss: 'concerned',
  blunder: 'alarmed',
};

export class ChessReviewer {
  private readonly phrases = new Phrasebook();
  private readonly viewer: ChessVerdict['side'] | null;
  private readonly named = new Set<string>();

  constructor(viewer: string | null) {
    this.viewer = viewer === 'white' || viewer === 'black' ? viewer : null;
  }

  mood(verdict: ChessVerdict): CoachMood {
    if (isRegretted(verdict.grade) && this.theirs(verdict)) return 'surprised';
    return MOOD[verdict.grade];
  }

  comment(verdict: ChessVerdict): string {
    if (isRegretted(verdict.grade)) return this.slip(verdict);
    return verdict.grade === 'brilliant'
      ? this.brilliant(verdict)
      : this.praise(verdict, verdict.grade);
  }

  private theirs(verdict: ChessVerdict): boolean {
    return this.viewer !== null && verdict.side !== this.viewer;
  }

  private cost(verdict: ChessVerdict): string {
    const fault = firstTold(verdict.faults, faultTold);
    if (fault !== null) return this.phrases.say(fault.topic, fault.lines);
    if (verdict.grade === 'miss') return this.plain('miss');
    return swingLine(verdict) ?? this.plain(verdict.grade);
  }

  private plain(grade: MoveGrade): string {
    return grade === 'brilliant'
      ? ''
      : this.phrases.say(grade, plainLines(grade));
  }

  private slip(verdict: ChessVerdict): string {
    const cost = this.cost(verdict);
    if (this.theirs(verdict)) {
      const chance = this.phrases.say('chance', [
        t`That's your chance.`,
        t`Something to use here.`,
        t`Good news for you.`,
      ]);
      return `${cost} ${chance}`;
    }
    if (verdict.better === null) return cost;
    const move = verdict.better.san;
    const better = this.phrases.say('better', [
      t`${move} was stronger.`,
      t`${move} was the one to find.`,
      t`Better was ${move}.`,
    ]);
    return `${cost} ${better}`;
  }

  private brilliant(verdict: ChessVerdict): string {
    const given = firstTold(verdict.merits, (fact) =>
      fact.kind === 'sacrifices' ? pieceName(fact.piece) : null
    );
    return given === null
      ? t`Brilliant! A very hard move to see.`
      : t`Brilliant! Giving up the ${given} pays off.`;
  }

  private opening(verdict: ChessVerdict): string | null {
    const name = verdict.opening;
    if (name === null || this.named.has(name)) return null;
    this.named.add(name);
    return openingIdea(name);
  }

  private praise(verdict: ChessVerdict, grade: PlainGrade): string {
    const opening = this.opening(verdict);
    if (opening !== null) return opening;
    const gain = verdict.retakes ? null : firstTold(verdict.merits, gainTold);
    if (gain !== null) return this.phrases.say(gain.topic, gain.lines);
    if (verdict.retakes)
      return this.phrases.say('takes back', [
        t`Takes back.`,
        t`The natural reply: take back.`,
        t`And takes back.`,
      ]);
    if (grade === 'great' || grade === 'forced') return this.plain(grade);
    const idea = firstTold(verdict.merits, ideaTold);
    return idea === null
      ? this.plain(grade)
      : this.phrases.say(idea.topic, idea.lines);
  }
}
