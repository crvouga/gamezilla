import {
  FRAME_NO_NEXT,
  FRAME_NO_PLAY,
} from '@libs/game-session-client-ts/game-frame-empty';
import type {
  FramePlaySeat,
  FrameRecord,
  FrameSeatChoices,
  FrameSetup,
  FrameSetupSeat,
  FrameStatus,
} from '@libs/game-session-client-ts/game-frame-view-types';
import type { GameSessionPlace } from '@libs/game-session-client-ts/game-session-places';
import type { GameSessionScreenViewProps } from '@libs/game-session-client-ts/game-session-screen-view';
import { PlayBotsScreenView } from '@libs/game-session-client-ts/play-bots-screen-view';
import { PlayFriendScreenView } from '@libs/game-session-client-ts/play-friend-screen-view';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';

/** A seat while the game is played. */
export function playSeat(
  side: GameSide,
  name: string,
  over: Partial<FramePlaySeat> = {}
): FramePlaySeat {
  return {
    side,
    sideLabel: `${name}'s side`,
    holder: { kind: 'person', person: `${name}-id` },
    plainName: name,
    swatch: { mark: '●' },
    clock: null,
    stat: null,
    state: null,
    standIn: false,
    committed: false,
    choosing: false,
    facts: [],
    deciding: false,
    reclaim: false,
    ...over,
  };
}

/** Everything a host may put in a seat. */
export const HOST_CHOICES: FrameSeatChoices = {
  localPlayers: true,
  bots: true,
  difficulties: [],
  difficulty: undefined,
  invitees: [
    { person: 'avery-id', plainName: 'avery', disabled: true },
    { person: 'jordan-id', plainName: 'jordan', disabled: false },
  ],
};

/** A seat while the game is set up. */
export function setupSeat(
  side: GameSide,
  holder: FrameSetupSeat['holder'],
  plainName: string,
  over: Partial<FrameSetupSeat> = {}
): FrameSetupSeat {
  return {
    side,
    sideLabel: side === 'white' ? 'First side' : 'Second side',
    holder,
    plainName,
    swatch: { mark: side === 'white' ? '●' : '◆' },
    clock: null,
    host: false,
    visiting: false,
    own: false,
    ready: false,
    invitation: null,
    canSit: false,
    canLeave: false,
    choices: null,
    ...over,
  };
}

/** A host with a bot opposite: ready, and able to start. */
export function hostSetup(over: Partial<FrameSetup> = {}): FrameSetup {
  return {
    viewerNotice: null,
    takeSeat: null,
    seats: [
      setupSeat('white', { kind: 'person', person: 'avery-id' }, 'avery', {
        host: true,
        own: true,
        ready: true,
        canLeave: true,
        choices: HOST_CHOICES,
      }),
      setupSeat('black', { kind: 'bot', level: 'medium' }, 'Bot (medium)', {
        ready: true,
        choices: {
          ...HOST_CHOICES,
          difficulties: ['easy', 'medium', 'hard'],
          difficulty: 'medium',
        },
      }),
    ],
    privateSetup: null,
    options: null,
    start: {
      reason: null,
      hostStarts: false,
      readiness: { ready: true, blocked: false },
      canStart: true,
    },
    ...over,
  };
}

/** The line about a game played by turns. */
export function status(over: Partial<FrameStatus> = {}): FrameStatus {
  return {
    lineup: 'First side: avery. Second side: jordan.',
    description: 'First side to move.',
    plainTurn: true,
    emphasis: 'yours',
    tone: 'neutral',
    sending: false,
    minutes: 0,
    increment: 0,
    ...over,
  };
}

/** The record of a game played by turns, at its latest move. */
export function record(
  moves: readonly string[],
  over: Partial<FrameRecord> = {}
): FrameRecord {
  return {
    earlier: [],
    selection: 'live',
    turns: true,
    moves,
    perTurn: 2,
    movers: [],
    displayedPly: moves.length,
    error: '',
    history: true,
    ...over,
  };
}

const resolved = async (): Promise<void> => undefined;

/** A two-seat game in play, with the viewer to move. */
export function frameProps(
  over: Partial<GameSessionScreenViewProps> = {}
): GameSessionScreenViewProps {
  return {
    title: 'Counting race',
    phase: 'active',
    place: { screen: 'stage' },
    viewerSide: 'white',
    watchers: 0,
    connection: 'online',
    error: '',
    stopped: false,
    status: status(),
    canCreate: true,
    sides: ['white', 'black'],
    opponents: null,
    setup: null,
    table: {
      shape: 'strip',
      near: playSeat('white', 'avery', { deciding: true }),
      others: [playSeat('black', 'jordan')],
    },
    play: { ...FRAME_NO_PLAY, canOfferDraw: true, canResign: true },
    result: null,
    next: FRAME_NO_NEXT,
    record: record(['1', '2', '3']),
    board: <output data-testid="story-board" />,
    quickStart: true,
    onChoose: resolved,
    onReady: resolved,
    onStartBots: resolved,
    onChallenge: resolved,
    onRandomSetup: resolved,
    onBack: () => undefined,
    onSeek: () => undefined,
    onReturnLive: () => undefined,
    onSelectRecord: () => undefined,
    onOpenHistory: () => undefined,
    onOpen: () => undefined,
    onClose: () => undefined,
    ...over,
  };
}

/** A game being set up by its host, on `place`. */
export function setupProps(
  place: GameSessionPlace = { screen: 'setup' },
  over: Partial<GameSessionScreenViewProps> = {}
): GameSessionScreenViewProps {
  return frameProps({
    phase: 'configuring',
    place,
    status: status({ description: 'Ready to start.', emphasis: 'neutral' }),
    setup: hostSetup(),
    play: { ...FRAME_NO_PLAY, canCancel: true },
    record: record([]),
    ...over,
  });
}

const SCREEN_VIEWS = {
  'vs-human': PlayFriendScreenView,
  'vs-bot': PlayBotsScreenView,
};

/**
 * Mount the frame at a phone's width (390) or a desktop's (1440), as Play a
 * Friend draws it unless `mode` asks for Play Bots.
 */
export function mountFrame(
  props: () => GameSessionScreenViewProps,
  width: 390 | 1440 = 390,
  mode: keyof typeof SCREEN_VIEWS = 'vs-human'
) {
  const time = createHarnessClock();
  const View = SCREEN_VIEWS[mode];
  return renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width, height: width === 390 ? 844 : 900 }}>
        <SurfaceStackProvider>
          <View {...props()} />
        </SurfaceStackProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
}
