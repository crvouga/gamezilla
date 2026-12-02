import type {
  GameCue,
  GameCueMover,
  GameCues,
  GameCueTransition,
  LifecycleCue,
} from '@pkgs/turn-game-shared-ts/game-cue';

export type GameCuePhase =
  | 'idle'
  | 'searching'
  | 'preparing'
  | 'playing'
  | 'over';

export type GameCueEnding = Extract<
  LifecycleCue,
  'win' | 'lose' | 'draw' | 'resign' | 'time-expired' | 'game-end'
>;

export type GameCueMoment = {
  readonly gameId: string;
  readonly phase: GameCuePhase;
  readonly position: string;
  readonly action: string | null;
  readonly watching: boolean;
  readonly viewerToMove: boolean | null;
  readonly ending: GameCueEnding | null;
  readonly drawOffered: boolean;
  readonly rematchOffered: boolean;
  readonly opponentAway: boolean;
  readonly watchers: number;
};

export const IDLE_MOMENT: GameCueMoment = {
  gameId: '',
  phase: 'idle',
  position: '',
  action: null,
  watching: false,
  viewerToMove: null,
  ending: null,
  drawOffered: false,
  rematchOffered: false,
  opponentAway: false,
  watchers: 0,
};

const sameGame = (before: GameCueMoment, after: GameCueMoment): boolean =>
  before.gameId === after.gameId;

const underWay = (moment: GameCueMoment): boolean =>
  moment.phase === 'preparing' || moment.phase === 'playing';

function moverOf(moment: GameCueMoment): GameCueMover {
  if (moment.watching) return 'watcher';
  return moment.viewerToMove === false ? 'opponent' : 'viewer';
}

export function positionTransition(
  before: GameCueMoment,
  after: GameCueMoment
): GameCueTransition | null {
  if (
    !sameGame(before, after) ||
    before.phase !== 'playing' ||
    before.position === after.position ||
    (after.phase !== 'playing' && after.phase !== 'over')
  )
    return null;
  return {
    before: before.position,
    after: after.position,
    action: after.action,
    mover: moverOf(before),
  };
}

function startsGame(before: GameCueMoment, after: GameCueMoment): boolean {
  if (after.phase !== 'playing') return false;
  return (
    before.phase === 'preparing' ||
    (before.phase === 'over' && !sameGame(before, after))
  );
}

function turnPassedToViewer(
  before: GameCueMoment,
  after: GameCueMoment
): boolean {
  return (
    sameGame(before, after) &&
    before.phase === 'playing' &&
    after.phase === 'playing' &&
    before.viewerToMove === false &&
    after.viewerToMove === true
  );
}

function endsGame(before: GameCueMoment, after: GameCueMoment): boolean {
  return (
    sameGame(before, after) &&
    before.phase === 'playing' &&
    after.phase === 'over'
  );
}

function searchCues(
  before: GameCueMoment,
  after: GameCueMoment
): readonly LifecycleCue[] | null {
  if (after.phase === 'searching')
    return before.phase === 'searching' ? [] : ['searching'];
  return before.phase === 'searching' && underWay(after)
    ? ['match-found']
    : null;
}

function phaseCues(
  before: GameCueMoment,
  after: GameCueMoment
): readonly LifecycleCue[] {
  const search = searchCues(before, after);
  if (search !== null) return search;
  if (startsGame(before, after)) return ['game-start'];
  if (endsGame(before, after))
    return after.ending === null ? [] : [after.ending];
  return turnPassedToViewer(before, after) ? ['your-turn'] : [];
}

function presenceCues(
  before: GameCueMoment,
  after: GameCueMoment
): readonly LifecycleCue[] {
  if (!sameGame(before, after) || !underWay(after)) return [];
  const cues: LifecycleCue[] = [];
  if (before.opponentAway !== after.opponentAway)
    cues.push(after.opponentAway ? 'opponent-left' : 'opponent-joined');
  if (after.watchers > before.watchers) cues.push('spectator-joined');
  return cues;
}

function offerCues(
  before: GameCueMoment,
  after: GameCueMoment
): readonly LifecycleCue[] {
  if (!sameGame(before, after)) return [];
  const cues: LifecycleCue[] = [];
  if (!before.drawOffered && after.drawOffered) cues.push('draw-offer');
  if (!before.rematchOffered && after.rematchOffered) cues.push('rematch');
  return cues;
}

export function lifecycleCues(
  before: GameCueMoment,
  after: GameCueMoment
): readonly LifecycleCue[] {
  return [
    ...phaseCues(before, after),
    ...presenceCues(before, after),
    ...offerCues(before, after),
  ];
}

export function momentCues(
  before: GameCueMoment,
  after: GameCueMoment,
  declared: (position: string) => GameCues | undefined
): readonly GameCue[] {
  const transition = positionTransition(before, after);
  const table = transition === null ? undefined : declared(after.position);
  return [
    ...(typeof table === 'function' && transition !== null
      ? table(transition)
      : []),
    ...lifecycleCues(before, after),
  ];
}
