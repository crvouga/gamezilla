import { useClock } from '@pkgs/clock-client-ts/solid';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import { useOptionalSoundEngine } from '@pkgs/sounds-client-ts/solid';
import type { SoundId } from '@pkgs/sounds-shared-ts/sound-id';
import {
  type GameCuePort,
  GameCuePortProvider,
} from '@pkgs/turn-game-client-ts/game-cue-port';
import type {
  GameAmbienceTheme,
  GameCue,
} from '@pkgs/turn-game-shared-ts/game-cue';
import type { JSX } from '@solidjs/web';

export const GAME_CUE_SOUNDS: Readonly<Record<GameCue, SoundId>> = {
  searching: 'multiplayer.searching',
  'match-found': 'multiplayer.matchmakingFound',
  'game-start': 'multiplayer.gameStarting',
  'your-turn': 'gameplay.turnStart',
  'opponent-joined': 'social.playerJoined',
  'opponent-left': 'social.playerLeft',
  'countdown-tick': 'multiplayer.countdownTick',
  'countdown-final': 'multiplayer.countdownFinal',
  'low-on-time': 'gameplay.timerWarning',
  'time-expired': 'gameplay.timerExpired',
  win: 'gameplay.victory',
  lose: 'gameplay.defeat',
  draw: 'gameplay.draw',
  resign: 'gameplay.resign',
  'game-end': 'multiplayer.gameEnded',
  'draw-offer': 'gameplay.drawOffer',
  rematch: 'gameplay.rematch',
  'spectator-joined': 'multiplayer.spectatorJoined',
  refused: 'gameplay.invalidMove',
  select: 'gameplay.select',
  deselect: 'gameplay.deselect',
  move: 'gameplay.move',
  capture: 'gameplay.capture',
  place: 'gameplay.place',
  push: 'gameplay.push',
  drop: 'gameplay.drop',
  land: 'gameplay.land',
  'shot-fired': 'gameplay.shotFired',
  hit: 'gameplay.hit',
  miss: 'gameplay.miss',
  sunk: 'gameplay.sunk',
  'sonar-ping': 'gameplay.sonarPing',
  'ship-place': 'gameplay.shipPlace',
  'ship-rotate': 'gameplay.shipRotate',
  'card-deal': 'gameplay.cardDeal',
  'card-play': 'gameplay.cardPlay',
  'trick-taken': 'gameplay.trickTaken',
  'hearts-broken': 'gameplay.heartsBroken',
  'shoot-the-moon': 'gameplay.shootMoon',
  'wall-placed': 'gameplay.wallPlace',
  'path-extend': 'gameplay.pathExtend',
  'pair-connected': 'gameplay.pairConnected',
  'path-cut': 'gameplay.pathCut',
  'word-accepted': 'gameplay.wordAccepted',
  'word-rejected': 'gameplay.wordRejected',
  'crate-home': 'gameplay.crateHome',
  serve: 'gameplay.serve',
  'bounce-paddle': 'gameplay.bouncePaddle',
  'bounce-wall': 'gameplay.bounceWall',
  steer: 'gameplay.steer',
  crash: 'gameplay.crash',
  point: 'gameplay.scoreIncrease',
  danger: 'gameplay.danger',
  combo: 'gameplay.combo',
  'puzzle-correct': 'gameplay.puzzleCorrect',
  'puzzle-wrong': 'gameplay.puzzleWrong',
  'puzzle-solved': 'gameplay.puzzleSolved',
  'pack-completed': 'gameplay.packCompleted',
  'puzzle-hint': 'gameplay.puzzleHint',
  'rating-gain': 'gameplay.ratingGain',
  'rating-loss': 'gameplay.ratingLoss',
};

export const GAME_AMBIENCE_SOUNDS: Readonly<
  Record<GameAmbienceTheme, SoundId>
> = {
  'battleship-ocean': 'music.battleshipOcean',
};

export const GAME_CUE_COOLDOWN_MS = 40;

export function createGameCuePort(args: {
  readonly clock: Clock;
  readonly play: (sound: SoundId) => void;
  readonly startMusic?: (sound: SoundId) => () => void;
}): GameCuePort {
  const lastPlayed = new Map<GameCue, number>();
  return {
    play: (cue) => {
      const now = args.clock.now();
      const last = lastPlayed.get(cue);
      if (last !== undefined && now - last < GAME_CUE_COOLDOWN_MS) return;
      lastPlayed.set(cue, now);
      args.play(GAME_CUE_SOUNDS[cue]);
    },
    ambience: (theme) =>
      args.startMusic?.(GAME_AMBIENCE_SOUNDS[theme]) ?? (() => undefined),
  };
}

export function GameCueSoundProvider(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const engine = useOptionalSoundEngine();
  const port = createGameCuePort({
    clock: useClock(),
    play: (sound) => engine?.().play(sound),
    startMusic: (sound) => engine?.().startMusic(sound) ?? (() => undefined),
  });
  return (
    <GameCuePortProvider port={port}>{props.children}</GameCuePortProvider>
  );
}
