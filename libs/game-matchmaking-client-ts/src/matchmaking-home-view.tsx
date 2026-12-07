import { timeControlOf } from '@libs/game-matchmaking-shared-ts/time-control';
import type { DenialView } from '@libs/permissions-client-ts/denial-surface-view';
import { GameSetupMode } from '@libs/spaces-client-ts/game-setup-mode';
import { t } from '@lingui/core/macro';
import { GameActionButton } from '@pkgs/game-ui-client-ts/game-action-button';
import {
  GameLobbyDock,
  GameModeCard,
} from '@pkgs/game-ui-client-ts/game-lobby';
import { Plural, Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { ActionNotice } from '@pkgs/ui-root-client-ts/action-notice';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { ClockIcon } from '@pkgs/ui-root-client-ts/icons';
import {
  RulesArt,
  StatsArt,
  TimeControlArt,
} from '@pkgs/ui-root-client-ts/illustration';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import {
  MultiplayerLobbyPlace,
  type MultiplayerPlaceFrame,
} from './multiplayer-place-frame';
import type { MultiplayerPlace } from './multiplayer-places';
import {
  MultiplayerRatingFigure,
  type MultiplayerRatingView,
} from './multiplayer-ratings';
import { ReturnOffer } from './return-to-game-offer';
import { SpeedName } from './speed-name';
import { timeControlWords } from './time-control-name';
import type { UnfinishedGame } from './use-unfinished-game';

export type MultiplayerFindChoice = {
  readonly players: number;
  readonly timed: boolean;
  readonly timeControl: string;
  readonly fresh?: boolean | undefined;
};

type FindProps = MultiplayerPlaceFrame & {
  readonly title: string;
  /** How the game is won, in one sentence, where the game says. */
  readonly goal?: string | undefined;
  readonly find: MultiplayerFindChoice;
  /**
   * Searching is refused for now (a guest's daily games are used up): the
   * notice says why and how to go on, and the command waits, held back.
   */
  readonly findRefused?: boolean | undefined;
  /**
   * No connection: said on the dock's status line, right over the held
   * command it explains, never in a card that can be dismissed.
   */
  readonly offline?: boolean | undefined;
  /**
   * The way past a refusal (Sign in, once a guest's games are used): it
   * takes the dock's place, the one filled command, instead of a Find
   * that cannot be pressed.
   */
  readonly forward?:
    | { readonly label: string; readonly onPress: () => void }
    | undefined;
  /**
   * Why searching is refused (a guest's daily games are used), said right
   * over the dock's command that answers it, never a screen away.
   */
  readonly denial?: DenialView | undefined;
  readonly ratings: readonly MultiplayerRatingView[];
  readonly onOpen: (place: MultiplayerPlace) => void;
  /** Starts a search, at the chosen time control when the game is timed. */
  readonly onFind: (timeControl: string | undefined) => Promise<void>;
  /**
   * The person's unfinished game, offered in place of the search's command:
   * seeking is never offered while a game is unfinished.
   */
  readonly returnTo?: UnfinishedGame | undefined;
  /** Goes back to that game's board. */
  readonly onReturn?: (() => void) | undefined;
  /**
   * How many matched games are left today, said only once few are, with the
   * way to play unlimited (its unlock's label and action).
   */
  readonly gamesLeft?: MatchedGamesLeftView | undefined;
};

export type MatchedGamesLeftView = {
  readonly left: number;
  readonly action?:
    | { readonly label: string; readonly onPress: () => void }
    | undefined;
};

function GamesLeftNotice(props: {
  readonly gamesLeft: MatchedGamesLeftView;
}): JSX.Element {
  const left = () => props.gamesLeft.left;
  return (
    <ActionNotice
      icon={ClockIcon}
      title={
        <Plural
          value={left()}
          one="# free game left today"
          other="# free games left today"
        />
      }
      body={<Trans>Accounts play unlimited games.</Trans>}
      action={
        props.gamesLeft.action === undefined
          ? undefined
          : {
              label: <>{props.gamesLeft.action.label}</>,
              onClick: () => props.gamesLeft.action?.onPress(),
            }
      }
      dataSet={{
        testid: 'multiplayer-games-left',
        left: String(left()),
      }}
    />
  );
}

function FindEyebrow(props: {
  readonly find: MultiplayerFindChoice;
}): JSX.Element {
  return (
    <>
      <Trans>Ranked match</Trans>
      {'\u00a0· '}
      <Text variant="inherit" testId="multiplayer-find-rated">
        <Trans>Rated</Trans>
      </Text>
      <Show when={!props.find.timed}>
        {'\u00a0· '}
        <Text variant="inherit" testId="multiplayer-find-clock">
          <Trans>Untimed</Trans>
        </Text>
      </Show>
    </>
  );
}

function PlayersNeeded(props: {
  readonly find: MultiplayerFindChoice;
}): JSX.Element {
  const count = () => props.find.players;
  return (
    <Show
      when={props.find.timed}
      fallback={
        <Trans>
          A game needs {count()} players including you. Find {count() - 1} other
          players.
        </Trans>
      }
    >
      <Trans>
        A game needs {count()} players including you. Find {count() - 1} other
        players at the same clock choice.
      </Trans>
    </Show>
  );
}

function ratingAtStake(props: FindProps): MultiplayerRatingView | undefined {
  if (!props.find.timed) return props.ratings[0];
  const speed = timeControlOf(props.find.timeControl)?.speed;
  return props.ratings.find((rating) => rating.pool === speed);
}

function TimeControlRow(props: FindProps): JSX.Element {
  const words = () => timeControlWords(props.find.timeControl);
  return (
    <MenuRow
      leading={<TimeControlArt />}
      title={words()}
      caption={
        <SpeedName speed={timeControlOf(props.find.timeControl)?.speed ?? ''} />
      }
      aria-label={t`Time control: ${words()}`}
      onClick={() => props.onOpen({ screen: 'time-control' })}
      dataSet={{
        testid: 'multiplayer-open-time-control',
        'time-control': props.find.timeControl,
      }}
    />
  );
}

function TimeControlChoice(props: FindProps): JSX.Element {
  return (
    <Show when={props.find.timed}>
      <MenuSection dataSet={{ testid: 'multiplayer-time-control-choice' }}>
        <TimeControlRow {...props} />
      </MenuSection>
    </Show>
  );
}

function MatchRows(props: FindProps): JSX.Element {
  return (
    <MenuSection
      title={<Trans>Your match</Trans>}
      footer={
        props.find.players > 2 ? (
          <Text variant="inherit" testId="multiplayer-find-players">
            <PlayersNeeded find={props.find} />
          </Text>
        ) : undefined
      }
    >
      <Show when={props.find.timed && props.returnTo !== undefined}>
        <TimeControlRow {...props} />
      </Show>
      <MenuRow
        leading={<StatsArt />}
        title={<Trans>Your ratings</Trans>}
        value={
          <Show when={ratingAtStake(props)}>
            {(rating) => <MultiplayerRatingFigure rating={rating()} />}
          </Show>
        }
        onClick={() => props.onOpen({ screen: 'ratings', from: 'home' })}
        dataSet={{ testid: 'multiplayer-open-ratings' }}
      />
    </MenuSection>
  );
}

function FindAbout(props: Pick<FindProps, 'onOpen'>): JSX.Element {
  return (
    <MenuSection
      footer={
        <Text variant="inherit" testId="multiplayer-find-space">
          <Trans>
            The game opens in this space, where everyone can watch. Your
            opponent plays from their own space.
          </Trans>
        </Text>
      }
    >
      <MenuRow
        leading={<RulesArt />}
        title={<Trans>How it works</Trans>}
        onClick={() => props.onOpen({ screen: 'guide' })}
        dataSet={{ testid: 'multiplayer-open-guide' }}
      />
    </MenuSection>
  );
}

function DockDenial(props: { readonly denial: DenialView }): JSX.Element {
  const body = () => props.denial.body;
  return (
    <>
      <P
        variant="bodyBold"
        align="center"
        role="status"
        dataSet={body() === undefined ? props.denial.dataSet : undefined}
      >
        {props.denial.title}
      </P>
      <Show when={body()}>
        {(text) => (
          <P
            variant="caption"
            tone="secondary"
            align="center"
            dataSet={props.denial.dataSet}
          >
            {text()}
          </P>
        )}
      </Show>
    </>
  );
}

function DockOfflineLine(): JSX.Element {
  return (
    <P
      variant="caption"
      tone="warning"
      align="center"
      role="status"
      lines={2}
      testId="multiplayer-offline"
    >
      <Trans>
        You're offline. Find an opponent comes back with the connection.
      </Trans>
    </P>
  );
}

function DockFindButton(props: FindProps): JSX.Element {
  const many = () => props.find.players > 2;
  return (
    <GameActionButton
      title={
        <Show when={many()} fallback={<Trans>Find an opponent</Trans>}>
          <Trans>Find players</Trans>
        </Show>
      }
      successLabel={
        <Show when={many()} fallback={<Trans>Opponent search accepted</Trans>}>
          <Trans>Player search accepted</Trans>
        </Show>
      }
      operation={() =>
        props.onFind(props.find.timed ? props.find.timeControl : undefined)
      }
      successHoldMs={0}
      variant="solid"
      size="lg"
      fullWidth
      disabled={props.findRefused === true}
      dataSet={{ testid: 'multiplayer-find' }}
    />
  );
}

function FindDock(props: FindProps): JSX.Element {
  return (
    <GameLobbyDock
      status={
        <>
          <Show when={props.denial}>
            {(denial) => <DockDenial denial={denial()} />}
          </Show>
          <Show when={props.offline === true}>
            <DockOfflineLine />
          </Show>
        </>
      }
    >
      <TimeControlChoice {...props} />
      <Show when={props.forward} keyed>
        {(forward) => (
          <Button
            title={forward.label}
            size="lg"
            fullWidth
            onClick={() => forward.onPress()}
            dataSet={{ testid: 'multiplayer-find-forward' }}
          />
        )}
      </Show>
      <Show when={props.forward === undefined}>
        <DockFindButton {...props} />
      </Show>
    </GameLobbyDock>
  );
}

/**
 * Finding an opponent, or the other players of a bigger game: one compact
 * card of what will be played (ranked and rated over the game's name and
 * how it is won), the match's choices as rows (the clock, the rating it
 * plays for), how a search works under them, and the search's one command
 * in a dock at the foot of the screen — or, while the person has an
 * unfinished game, the way back to it in its place. Nothing is said twice.
 */
export function MatchmakingHomeView(props: FindProps): JSX.Element {
  return (
    <MultiplayerLobbyPlace
      {...props}
      dock={
        <Show when={props.returnTo} fallback={<FindDock {...props} />}>
          {(game) => (
            <GameLobbyDock>
              <ReturnOffer
                game={game()}
                placement="inline"
                finishFirst
                onReturn={() => props.onReturn?.()}
              />
            </GameLobbyDock>
          )}
        </Show>
      }
    >
      <GameModeCard
        eyebrow={<FindEyebrow find={props.find} />}
        title={props.title}
        summary={props.goal}
        dataSet={{ testid: 'multiplayer-find-conditions' }}
      />
      <Show when={props.returnTo === undefined}>
        <GameSetupMode />
      </Show>
      <Show when={props.find.fresh === true}>
        <P variant="caption" tone="secondary" testId="multiplayer-unavailable">
          <Text variant="inherit" role="status">
            <Trans>
              No ranked game here yet. Your first search starts one.
            </Trans>
          </Text>
        </P>
      </Show>
      <Show when={props.returnTo === undefined ? props.gamesLeft : undefined}>
        {(gamesLeft) => <GamesLeftNotice gamesLeft={gamesLeft()} />}
      </Show>
      <MatchRows {...props} />
      <FindAbout onOpen={props.onOpen} />
    </MultiplayerLobbyPlace>
  );
}
