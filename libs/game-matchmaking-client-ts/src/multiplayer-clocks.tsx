import type {
  MultiplayerGame,
  MultiplayerSide,
} from '@libs/game-matchmaking-shared-ts/game-state';
import {
  clockLeftMs,
  clockLowOnTime,
  clockRunning,
  sideToMove,
} from '@libs/game-matchmaking-shared-ts/multiplayer-clock';
import { isDailyTimeControl } from '@libs/game-matchmaking-shared-ts/time-control';
import { t } from '@lingui/core/macro';
import { createTimedValue } from '@pkgs/clock-client-ts/solid';
import { GameClock } from '@pkgs/game-ui-client-ts/game-clock';
import { useGameSideLabel } from '@pkgs/turn-game-client-ts/use-game-side-label';
import type { JSX } from '@solidjs/web';
import {
  clockLabel,
  dailyClockParts,
  dailyClockStepMs,
  liveClockLabel,
  liveClockStepMs,
} from './multiplayer-format';
import { daysText, hoursText, minutesText } from './multiplayer-time-left';
import { useOfflineSince } from './use-offline-since';

function dailyClockLabel(ms: number): string {
  const parts = dailyClockParts(ms);
  if (parts.unit === 'seconds') return clockLabel(parts.ms);
  if (parts.unit === 'hours') return t`${parts.hours}h ${parts.minutes}m`;
  return parts.hours === 0
    ? t`${parts.days}d`
    : t`${parts.days}d ${parts.hours}h`;
}

function dailyClockSpoken(ms: number): string {
  const parts = dailyClockParts(ms);
  if (parts.unit === 'seconds') return clockLabel(parts.ms);
  if (parts.unit === 'hours')
    return `${hoursText(parts.hours)} ${minutesText(parts.minutes)}`;
  return parts.hours === 0
    ? daysText(parts.days)
    : `${daysText(parts.days)} ${hoursText(parts.hours)}`;
}

function clockSpoken(
  label: string,
  time: { readonly spoken: string; readonly low: boolean }
): string {
  const left = time.spoken;
  return time.low
    ? t`${label} has ${left} left and is low on time`
    : t`${label} has ${left} left`;
}

/** One side's multiplayer clock, shown to both people and to watchers. */
export function MultiplayerClock(props: {
  readonly game: MultiplayerGame;
  readonly side: MultiplayerSide;
  /** No connection: the clock reads quiet, never the running highlight. */
  readonly muted?: boolean | undefined;
}): JSX.Element {
  const gameSideLabel = useGameSideLabel();
  const offlineSince = useOfflineSince();
  const daily = () => isDailyTimeControl(props.game.time_control);
  const time = createTimedValue(
    (now) => {
      const at = offlineSince() ?? now;
      const left = clockLeftMs(props.game, props.side, at);
      const low = clockLowOnTime(props.game, props.side, at);
      return daily()
        ? { shown: dailyClockLabel(left), spoken: dailyClockSpoken(left), low }
        : {
            shown: liveClockLabel(left),
            spoken: clockLabel(left),
            low,
          };
    },
    (_value, now) => {
      if (
        offlineSince() !== null ||
        !clockRunning(props.game) ||
        sideToMove(props.game) !== props.side
      )
        return null;
      const left = clockLeftMs(props.game, props.side, now);
      if (left <= 0) return null;
      return now + (daily() ? dailyClockStepMs(left) : liveClockStepMs(left));
    }
  );
  return (
    <GameClock
      active={
        props.muted !== true &&
        clockRunning(props.game) &&
        sideToMove(props.game) === props.side
      }
      label={gameSideLabel(props.game.fen, props.side)}
      low={time().low}
      value={time().shown}
      dataSet={{ testid: `multiplayer-${props.side}-clock` }}
      ariaLabel={clockSpoken(gameSideLabel(props.game.fen, props.side), time())}
    />
  );
}
