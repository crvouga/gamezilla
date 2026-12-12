import type {
  GameCueTransition,
  TableCue,
} from '@pkgs/turn-game-shared-ts/game-cue';
import { dealPoints } from './hearts-cards';
import { decodeHearts, type HeartsPosition } from './hearts-position';
import { heartsBroken } from './hearts-tricks';

const CARDS_IN_DEAL = 52;

function passed(before: HeartsPosition, after: HeartsPosition): boolean {
  return (
    before.phase === 'pass' &&
    after.phase === 'play' &&
    after.deal === before.deal
  );
}

function playedCard(before: HeartsPosition, after: HeartsPosition): boolean {
  return (
    before.phase === 'play' &&
    after.phase === 'play' &&
    after.deal === before.deal &&
    after.plays.length === before.plays.length + 1
  );
}

function endedDeal(before: HeartsPosition, after: HeartsPosition): boolean {
  return (
    before.phase === 'play' &&
    before.plays.length === CARDS_IN_DEAL - 1 &&
    (after.deal > before.deal || after.phase === 'done')
  );
}

function cardCues(
  before: HeartsPosition,
  after: HeartsPosition
): readonly TableCue[] {
  const cues: TableCue[] = ['card-play'];
  if (!heartsBroken(before) && heartsBroken(after)) cues.push('hearts-broken');
  if (after.plays.length % 4 === 0) cues.push('trick-taken');
  return cues;
}

function dealEndCues(after: HeartsPosition): readonly TableCue[] {
  const cues: TableCue[] = ['card-play', 'trick-taken'];
  if (after.last?.includes(dealPoints(after.format)) === true)
    cues.push('shoot-the-moon');
  if (after.phase !== 'done') cues.push('card-deal');
  return cues;
}

export function heartsCues(transition: GameCueTransition): readonly TableCue[] {
  if (transition.before === null) return [];
  const before = decodeHearts(transition.before);
  const after = decodeHearts(transition.after);
  if (before === null || after === null) return [];
  if (passed(before, after)) return ['select'];
  if (playedCard(before, after)) return cardCues(before, after);
  return endedDeal(before, after) ? dealEndCues(after) : [];
}
