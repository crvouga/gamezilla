import type { ChessMoveSoundPlayer } from '@pkgs/chess-board-core-shared-ts/move-sound';
import {
  createPlayFromStartHandles,
  useAudioPlaybackPort,
  useOptionalSoundsPreference,
  warmAudioPlayers,
} from '@pkgs/sounds-client-ts/solid';
import { chessSoundUrls } from '@pkgs/sounds-shared-ts/chess-sound-urls';
import type {
  PlayableAudioPlayer,
  PlayFromStartHandle,
} from '@pkgs/sounds-shared-ts/play-from-start';
import type {
  AudioPlaybackPort,
  AudioPlayerHandle,
} from '@pkgs/sounds-shared-ts/ports';
import { type Accessor, createEffect, onCleanup, untrack } from 'solid-js';
import { attemptQuietly } from './attempt-quietly';

const BOARD_SOUND_KEYS = [
  'move',
  'capture',
  'check',
  'castle',
  'promote',
  'illegal',
  'gameEnd',
] as const;

type BoardSoundKey = (typeof BOARD_SOUND_KEYS)[number];

type Bank = {
  readonly players: Readonly<Record<BoardSoundKey, AudioPlayerHandle>>;
  boards: number;
  readonly owners: Map<BoardSoundKey, symbol>;
};

const banks = new WeakMap<AudioPlaybackPort, Bank>();

function soundRecord<Value>(
  build: (key: BoardSoundKey) => Value
): Record<BoardSoundKey, Value> {
  return {
    move: build('move'),
    capture: build('capture'),
    check: build('check'),
    castle: build('castle'),
    promote: build('promote'),
    illegal: build('illegal'),
    gameEnd: build('gameEnd'),
  };
}

function createBank(port: AudioPlaybackPort): Bank {
  const players = soundRecord((key) => port.createPlayer(chessSoundUrls[key]));
  return { players, boards: 0, owners: new Map() };
}

function releaseBank(port: AudioPlaybackPort, bank: Bank): void {
  bank.boards -= 1;
  if (bank.boards > 0) return;
  banks.delete(port);
  for (const key of BOARD_SOUND_KEYS) {
    attemptQuietly(() => bank.players[key].remove());
  }
}

function warmBank(bank: Bank, handles: readonly PlayFromStartHandle[]): void {
  warmAudioPlayers(
    BOARD_SOUND_KEYS.map((key) => ({
      seekTo: (seconds: number) => bank.players[key].seekTo(seconds),
      play: () => bank.players[key].play(),
      pause: () => {
        if (!bank.owners.has(key)) bank.players[key].pause();
      },
    })),
    handles
  );
}

function boardPlayers(
  bank: Bank,
  owner: symbol,
  audible: () => boolean,
  masterVolume: () => number
): Record<BoardSoundKey, PlayableAudioPlayer> {
  return soundRecord((key) => ({
    seekTo: (seconds: number) => bank.players[key].seekTo(seconds),
    pause: () => {
      if (bank.owners.get(key) === owner) bank.players[key].pause();
    },
    play: () => {
      if (!audible()) return;
      bank.owners.set(key, owner);
      bank.players[key].volume = masterVolume();
      void bank.players[key].play();
    },
  }));
}

function cancelBoardSounds(
  bank: Bank,
  owner: symbol,
  handles: Readonly<Record<BoardSoundKey, PlayFromStartHandle>>
): () => void {
  return () => {
    for (const key of BOARD_SOUND_KEYS) {
      handles[key].cancel();
      if (bank.owners.get(key) !== owner) continue;
      bank.owners.delete(key);
      attemptQuietly(() => bank.players[key].pause());
    }
  };
}

export function createChessBoardSounds(
  enabled: Accessor<boolean>
): ChessMoveSoundPlayer & { readonly cancel: () => void } {
  const port = useAudioPlaybackPort();
  const preference = useOptionalSoundsPreference();
  const effectiveEnabled = (): boolean =>
    enabled() &&
    preference?.muted() !== true &&
    (preference?.masterVolume() ?? 1) > 0;
  const masterVolume = (): number => preference?.masterVolume() ?? 1;
  const existing = banks.get(port);
  const bank = existing ?? createBank(port);
  if (existing === undefined) banks.set(port, bank);
  bank.boards += 1;
  let closed = false;
  const audible = (): boolean => !closed && untrack(effectiveEnabled);
  const owner = Symbol('board-audio');
  const handles = createPlayFromStartHandles(
    boardPlayers(bank, owner, audible, masterVolume)
  );
  const handleList = BOARD_SOUND_KEYS.map((key) => handles[key]);
  const cancel = cancelBoardSounds(bank, owner, handles);
  if (existing === undefined) warmBank(bank, handleList);
  createEffect(effectiveEnabled, (on) => {
    if (!on) cancel();
  });
  onCleanup(() => {
    closed = true;
    cancel();
    releaseBank(port, bank);
  });
  const play = (key: BoardSoundKey): void => {
    if (audible()) handles[key].play();
  };
  return {
    cancel,
    playMove: () => play('move'),
    playCapture: () => play('capture'),
    playCheck: () => play('check'),
    playCastle: () => play('castle'),
    playPromote: () => play('promote'),
    playIllegal: () => play('illegal'),
    playGameEnd: () => play('gameEnd'),
  };
}
