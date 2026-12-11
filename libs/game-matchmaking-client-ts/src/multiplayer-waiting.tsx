import type { OpponentSearchRange } from '@libs/game-matchmaking-search-shared-ts/search-config';
import { GameActionButton } from '@pkgs/game-ui-client-ts/game-action-button';
import { GamePlayerBar } from '@pkgs/game-ui-client-ts/game-player-bar';
import { GameSearchStage } from '@pkgs/game-ui-client-ts/game-search-stage';
import type { GameTileMotif } from '@pkgs/game-ui-client-ts/game-tile';
import { Plural, Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { WifiOffIcon } from '@pkgs/ui-root-client-ts/icons';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { createMemo, Match, Show, Switch } from 'solid-js';
import { timeControlWords } from './time-control-name';

export type MultiplayerSearchView = {
  readonly players: number;
  readonly gameName: string;
  readonly motif: GameTileMotif;
  readonly goal?: string | undefined;
  readonly timeControl: string | null;
  readonly seconds: number;
  readonly rating?: string | undefined;
  readonly range?: OpponentSearchRange | undefined;
};

function WaitingDescription(props: {
  readonly search: MultiplayerSearchView;
}): JSX.Element {
  const count = () => props.search.players;
  return (
    <P variant="inherit" testId="multiplayer-waiting">
      <Show
        when={count() > 2}
        fallback={
          <Show
            when={props.search.timeControl}
            fallback={
              <Trans>Looking for a {props.search.gameName} opponent.</Trans>
            }
          >
            {(control) => (
              <Trans>
                Looking for a {control()} {props.search.gameName} opponent.
              </Trans>
            )}
          </Show>
        }
      >
        <Show
          when={props.search.timeControl}
          fallback={
            <Trans>
              Looking for {count() - 1} other players for{' '}
              {props.search.gameName}. A game needs {count()} players including
              you.
            </Trans>
          }
        >
          {(control) => (
            <Trans>
              Looking for {count() - 1} other players for{' '}
              {props.search.gameName} at {control()}. A game needs {count()}{' '}
              players including you.
            </Trans>
          )}
        </Show>
      </Show>
    </P>
  );
}

/** The search's one command: stopping it. */
export function MultiplayerStopSearch(props: {
  readonly multiple: boolean;
  readonly offline: boolean;
  readonly onStop: () => Promise<void>;
}): JSX.Element {
  return (
    <GameActionButton
      size="lg"
      fullWidth
      disabled={props.offline}
      loadingLabel={<Trans>Stopping search…</Trans>}
      title={
        <Show
          when={props.multiple}
          fallback={
            <Trans>
              Stop<VisuallyHidden> finding an opponent</VisuallyHidden>
            </Trans>
          }
        >
          <Trans>
            Stop<VisuallyHidden> finding players</VisuallyHidden>
          </Trans>
        </Show>
      }
      operation={() => props.onStop()}
      dataSet={{ testid: 'multiplayer-stop' }}
    />
  );
}

export type MultiplayerSearchYou = {
  readonly avatar: JSX.Element;
  readonly name: JSX.Element;
};

function SearchSeat(props: {
  readonly you: MultiplayerSearchYou;
  readonly timeControl: string | null;
  readonly rating?: string | undefined;
}): JSX.Element {
  return (
    <GamePlayerBar
      avatar={props.you.avatar}
      name={
        <Show when={props.rating} fallback={props.you.name}>
          {(rating) => (
            <>
              {props.you.name}{' '}
              <Text
                variant="inherit"
                tone="secondary"
                numeral
                testId="multiplayer-search-rating"
              >
                ({rating()})
              </Text>
            </>
          )}
        </Show>
      }
      trailing={
        <Show when={props.timeControl}>
          {(control) => (
            <Badge
              intent="neutral"
              label={
                <Text variant="inherit" testId="multiplayer-waiting-clock">
                  {timeControlWords(control())}
                </Text>
              }
            />
          )}
        </Show>
      }
      dataSet={{ testid: 'multiplayer-search-seat' }}
    />
  );
}

function WaitingDescriptionSlot(props: {
  readonly search: MultiplayerSearchView;
  readonly offline: boolean;
}): JSX.Element {
  return (
    <Show
      when={!props.offline}
      fallback={
        <P variant="inherit" testId="multiplayer-waiting-offline">
          <Trans>
            Your search is still open. Reconnect to see its progress or stop it.
          </Trans>
        </P>
      }
    >
      <WaitingDescription search={props.search} />
    </Show>
  );
}

function WaitingElapsed(props: {
  readonly search: MultiplayerSearchView;
  readonly offline: boolean;
}): JSX.Element {
  const shown = createMemo(() => ({ seconds: props.search.seconds }));
  return (
    <Show when={shown()} keyed>
      {({ seconds }) => (
        <Text variant="inherit">
          <ElapsedWords seconds={seconds} offline={props.offline} />
        </Text>
      )}
    </Show>
  );
}

function ElapsedWords(props: {
  readonly seconds: number;
  readonly offline: boolean;
}): JSX.Element {
  const seconds = () => props.seconds;
  return (
    <>
      <Show when={props.offline}>
        <Trans>Searched</Trans>{' '}
      </Show>
      <Switch
        fallback={
          <>
            <Text variant="inherit" testId="multiplayer-waiting-seconds">
              {seconds()}
            </Text>{' '}
            <Plural value={seconds()} one="second" other="seconds" />
          </>
        }
      >
        <Match when={seconds() >= 86_400}>
          <Plural
            value={Math.floor(seconds() / 86_400)}
            one="# day"
            other="# days"
          />
        </Match>
        <Match when={seconds() >= 3_600}>
          <Trans>
            {Math.floor(seconds() / 3_600)}h{' '}
            {Math.floor((seconds() % 3_600) / 60)}m
          </Trans>
        </Match>
        <Match when={seconds() >= 60}>
          <Trans>
            {Math.floor(seconds() / 60)}m{' '}
            {String(seconds() % 60).padStart(2, '0')}s
          </Trans>
        </Match>
      </Switch>
    </>
  );
}

function WaitingRange(props: {
  readonly range: OpponentSearchRange;
}): JSX.Element {
  return (
    <Text variant="inherit" testId="multiplayer-waiting-range">
      <Show when={props.range} keyed>
        {(range) => (
          <Text variant="inherit">
            <Show
              when={range.widest}
              fallback={<Trans>Matching within ±{range.radius} rating</Trans>}
            >
              <Trans>Widest rating range (±{range.maxRadius})</Trans>
            </Show>
          </Text>
        )}
      </Show>
    </Text>
  );
}

/**
 * A waiting search, on the board's place: its state (`Searching…`, what is
 * sought, how long, and the live rating range) over the person's seat with
 * their rating and the clock they chose.
 */
export function MultiplayerWaiting(props: {
  readonly search: MultiplayerSearchView;
  /** The person's own seat; the wait names no one without it. */
  readonly you?: MultiplayerSearchYou | undefined;
  /**
   * No connection: the stage says the search waits for it and resumes by
   * itself, with a still mark in place of the spinner.
   */
  readonly offline?: boolean | undefined;
}): JSX.Element {
  const offline = (): boolean => props.offline === true;
  return (
    <GameSearchStage
      motif={props.search.motif}
      mark={offline() ? <WifiOffIcon size="lg" tone="warning" /> : undefined}
      seat={
        <Show when={props.you}>
          {(you) => (
            <SearchSeat
              you={you()}
              timeControl={props.search.timeControl}
              rating={props.search.rating}
            />
          )}
        </Show>
      }
      title={
        <Show when={!offline()} fallback={<Trans>You're offline</Trans>}>
          <Trans>Searching…</Trans>
        </Show>
      }
      description={
        <WaitingDescriptionSlot search={props.search} offline={offline()} />
      }
      elapsed={<WaitingElapsed search={props.search} offline={offline()} />}
      detail={
        <Show when={!offline() ? props.search.range : undefined}>
          {(range) => <WaitingRange range={range()} />}
        </Show>
      }
    />
  );
}
