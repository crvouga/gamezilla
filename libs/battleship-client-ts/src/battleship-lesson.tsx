import {
  battleshipRules,
  resolveBattleshipShot,
} from '@libs/battleship-shared-ts/battleship-rules';
import {
  type GameLesson,
  practiceBoard,
} from '@libs/how-to-play-client-ts/lesson';
import { t } from '@lingui/core/macro';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';

const BattleshipBoard = deferredComponent(
  () => import('./battleship-board'),
  'BattleshipBoard'
);

const fleets = {
  white:
    'fleet:carrier@a1h;battleship@a3h;cruiser@a5h;submarine@a7h;destroyer@a9h',
  black:
    'fleet:carrier@f2h;battleship@f4h;cruiser@f6h;submarine@f8h;destroyer@f10h',
};
const Board = practiceBoard(BattleshipBoard, { setup: fleets.white });
function shoot(target: string) {
  return (position: string, cell: string) => {
    if (cell !== target) return null;
    const shot = resolveBattleshipShot(position, cell, fleets);
    return (
      shot && (battleshipRules.play(position, shot, '', [])?.position ?? null)
    );
  };
}

function shootSequence(
  shots: readonly { readonly target: string; readonly reply?: string }[]
) {
  return (position: string, cell: string, moveIndex: number) => {
    const step = shots[moveIndex];
    if (!step || cell !== step.target) return null;
    const shot = resolveBattleshipShot(position, cell, fleets);
    if (!shot) return null;
    const afterPlayer = battleshipRules.play(position, shot, '', [])?.position;
    if (afterPlayer === undefined) return null;
    if (step.reply === undefined) return afterPlayer;
    return (
      battleshipRules.play(afterPlayer, step.reply, '', [])?.position ?? null
    );
  };
}

export const battleshipLesson: GameLesson = [
  {
    Board,
    initial: battleshipRules.initial,
    play: shoot('f10'),
    id: 'find-a-ship',
    objective: () => t`Recognize a hit in opposing waters.`,
    title: () => t`Find a ship`,
    explanation: () =>
      t`Your opponent’s fleet is hidden on their grid. Each turn you pick a coordinate to fire on and see whether your shot hits a ship or misses in open water.`,
    prompt: () =>
      t`Aim at F10 in opposing waters, then choose Fire to reveal what is there.`,
    success: () =>
      t`A hit! Part of a ship is at F10. The rest is still hidden.`,
  },
  {
    Board,
    initial: () => battleshipRules.replay(['f10:hit', 'a2:miss'], 2),
    play: shoot('g10'),
    id: 'sink-the-destroyer',
    objective: () => t`Use a hit to find the rest of a ship.`,
    title: () => t`Sink the destroyer`,
    explanation: () =>
      t`Ships lie horizontally or vertically in unbroken lines. Once you score a hit, firing at adjacent squares reveals the rest of that ship until every square is sunk.`,
    prompt: () => t`Your opponent missed. Try G10 beside your hit, then fire.`,
    success: () =>
      t`You hit both squares of the destroyer and sank it. Sink the whole fleet to win.`,
  },
  {
    Board,
    initial: () =>
      battleshipRules.replay(['f6:hit', 'a2:miss', 'e6:miss', 'b2:miss'], 4),
    play: shoot('g6'),
    id: 'reverse-after-a-miss',
    objective: () => t`Switch sides when a shot beside a hit misses.`,
    title: () => t`Reverse after a miss`,
    explanation: () =>
      t`When one end of a hit turns up empty water, the rest of the ship must extend in another direction from your original hit.`,
    prompt: () =>
      t`F6 was a hit and E6 to its left missed. Fire to the right at G6 to trace the ship.`,
    success: () =>
      t`Another hit! When one direction misses, check the opposite side of your hit.`,
  },
  {
    Board,
    initial: () => battleshipRules.replay(['f6:hit', 'a2:miss'], 2),
    play: shootSequence([{ target: 'g6', reply: 'b2:miss' }, { target: 'h6' }]),
    reachedGoal: (_position, moveCount) => moveCount >= 2,
    id: 'sink-the-cruiser',
    objective: () => t`Follow a hit across three squares to sink a cruiser.`,
    title: () => t`Sink the cruiser`,
    explanation: () =>
      t`Two adjacent hits lock in a ship’s orientation. Keep firing along that same row or column until the ship is confirmed sunk.`,
    challenge: () =>
      t`A cruiser lies along row 6 starting at F6. Track it right and sink it in two shots.`,
    prompt: () => t`Start by firing at G6 to extend your hit rightward.`,
    nextPrompt: () =>
      t`Direct hit on G6! Keep following the same line to sink the cruiser.`,
    success: () =>
      t`Cruiser sunk! Once two hits line up, keep firing along that row or column until the ship goes down.`,
  },
  {
    Board,
    initial: () =>
      battleshipRules.replay(
        ['f4:hit', 'a2:miss', 'g4:hit', 'b2:miss', 'h4:hit', 'c2:miss'],
        6
      ),
    play: shoot('i4'),
    id: 'finish-the-battleship',
    objective: () => t`Sink a four-square battleship from three aligned hits.`,
    title: () => t`Finish the battleship`,
    explanation: () =>
      t`Each vessel has a fixed length—from a two-square destroyer up to a five-square carrier. If a ship is still afloat after three hits, at least one square remains along its line.`,
    challenge: () =>
      t`Three hits are lined up on row 4, and the ship is still afloat. Deliver the final shot.`,
    prompt: () =>
      t`Continue the line past H4 and fire at I4 to sink the battleship.`,
    success: () =>
      t`Battleship sunk! Tracking ship lengths tells you how many hits remain.`,
  },
];
