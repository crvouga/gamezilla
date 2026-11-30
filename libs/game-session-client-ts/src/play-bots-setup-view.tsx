import { t } from '@lingui/core/macro';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import type {
  BotDifficulty,
  GameSide,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { Button } from '@pkgs/ui-root-client-ts/button';
import {
  type GameChoice,
  GameChoiceGrid,
} from '@pkgs/ui-root-client-ts/game-choice-grid';
import {
  GameModeCard,
  GameOpponentCard,
} from '@pkgs/ui-root-client-ts/game-lobby';
import { GameSeatSwatch } from '@pkgs/ui-root-client-ts/game-seat-swatch';
import { GameActions } from '@pkgs/ui-root-client-ts/game-section';
import {
  ClockIcon,
  LockIcon,
  SlidersHorizontalIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import { FrameHolderAvatar, FrameHolderName } from './game-frame-people';
import { FrameLobbyPage } from './game-frame-shell';
import { FrameStartView } from './game-frame-start-line-view';
import { FrameClockWords } from './game-frame-status-view';
import type {
  FrameOptions,
  FrameSetup,
  FrameSetupSeat,
} from './game-frame-view-types';
import type { FramePlaceProps } from './game-session-screen-view';

type Props = FramePlaceProps & { readonly setup: FrameSetup };

const SEAT_AVATAR_SIZE = 32;
const OPPONENT_AVATAR_SIZE = 64;

/** Under the holder's name: the side's look and name. */
function SeatFacts(props: { readonly seat: FrameSetupSeat }): JSX.Element {
  return (
    <StackHorizontal gap="sm" align="center" wrap>
      <GameSeatSwatch look={props.seat.swatch} />
      <Text variant="caption">{props.seat.sideLabel}</Text>
    </StackHorizontal>
  );
}

function SeatName(props: Props & { readonly seat: FrameSetupSeat }) {
  return (
    <Text variant="inherit" testId={`play-bots-${props.seat.side}-person`}>
      <FrameHolderName
        holder={props.seat.holder}
        plainName={props.seat.plainName}
        people={props.people}
      />
    </Text>
  );
}

/** What a bot says of itself, by how strongly it plays. */
function botLine(level: BotDifficulty | undefined): string {
  switch (level) {
    case 'easy':
      return t`I'm still learning the game. Take your time.`;
    case 'medium':
      return t`I play a steady game. Let's see how you do.`;
    case 'hard':
      return t`I don't give much away. Bring your best game.`;
    case undefined:
      return t`Ready when you are.`;
  }
}

function strengthChoice(side: GameSide, level: BotDifficulty): GameChoice {
  const dataSet = { testid: `play-bots-${side}-difficulty-${level}` };
  switch (level) {
    case 'easy':
      return {
        value: level,
        title: <Trans>Easy</Trans>,
        detail: <Trans>Forgiving</Trans>,
        dataSet,
      };
    case 'medium':
      return {
        value: level,
        title: <Trans>Medium</Trans>,
        detail: <Trans>Balanced</Trans>,
        dataSet,
      };
    case 'hard':
      return {
        value: level,
        title: <Trans>Hard</Trans>,
        detail: <Trans>Relentless</Trans>,
        dataSet,
      };
  }
}

/**
 * A bot at the table, as the opponent the player is about to face: its
 * picture, what it says, and how strongly it plays, chosen on the card
 * itself. A refused choice leaves the card as it was; the frame's notice
 * says why.
 */
function BotOpponent(
  props: Props & {
    readonly seat: FrameSetupSeat;
    /** The only bot at the table speaks; several keep their cards short. */
    readonly speaks: boolean;
  }
): JSX.Element {
  const side = () => props.seat.side;
  const offered = () => props.seat.choices;
  const levels = () => offered()?.difficulties ?? [];
  const level = () =>
    props.seat.holder.kind === 'bot' ? props.seat.holder.level : undefined;
  return (
    <GameOpponentCard
      avatar={
        <FrameHolderAvatar
          holder={props.seat.holder}
          plainName={props.seat.plainName}
          size={OPPONENT_AVATAR_SIZE}
          setup
          people={props.people}
        />
      }
      name={<SeatName {...props} />}
      caption={<SeatFacts seat={props.seat} />}
      line={props.speaks ? botLine(level()) : undefined}
      dataSet={{
        testid:
          offered() === null
            ? `play-bots-${side()}`
            : `play-bots-${side()}-choices`,
      }}
    >
      <Show when={levels().length > 1}>
        <GameChoiceGrid
          label={<Trans>Strength</Trans>}
          choices={levels().map((each) => strengthChoice(side(), each))}
          value={offered()?.difficulty ?? ''}
          onChange={(value) => {
            const difficulty = levels().find((each) => each === value);
            if (difficulty === undefined) return;
            props
              .onChoose({ operation: 'difficulty', side: side(), difficulty })
              .catch(() => undefined);
          }}
        />
      </Show>
    </GameOpponentCard>
  );
}

/** A seat a person holds at a bot table: it only reads. */
function PersonSeatRow(
  props: Props & { readonly seat: FrameSetupSeat }
): JSX.Element {
  return (
    <MenuRow
      leading={
        <FrameHolderAvatar
          holder={props.seat.holder}
          plainName={props.seat.plainName}
          size={SEAT_AVATAR_SIZE}
          setup
          people={props.people}
        />
      }
      title={<SeatName {...props} />}
      caption={<SeatFacts seat={props.seat} />}
      dataSet={{ testid: `play-bots-${props.seat.side}` }}
    />
  );
}

const isBot = (seat: FrameSetupSeat): boolean => seat.holder.kind === 'bot';

/**
 * The table: each bot as an opponent card, then the people at it. A lone
 * person is headed `You`.
 */
function BotTable(props: Props): JSX.Element {
  const bots = () => props.setup.seats.filter(isBot);
  const people = () => props.setup.seats.filter((seat) => !isBot(seat));
  return (
    <StackVertical gap="lg" testId="play-bots-setup-seats">
      <For keyed={false} each={bots()}>
        {(seat) => (
          <BotOpponent {...props} seat={seat()} speaks={bots().length === 1} />
        )}
      </For>
      <Show when={people().length > 0}>
        <MenuSection
          title={
            <Show
              when={people().length === 1 && people()[0]?.own === true}
              fallback={<Trans>Players</Trans>}
            >
              <Trans>You</Trans>
            </Show>
          }
        >
          <For keyed={false} each={people()}>
            {(seat) => <PersonSeatRow {...props} seat={seat()} />}
          </For>
        </MenuSection>
      </Show>
    </StackVertical>
  );
}

function optionsSummary(options: FrameOptions): string {
  return options.groups
    .map((group) => {
      if (group.kind === 'count') return String(group.read(options.position));
      const value = group.read(options.position);
      return (
        group.options.find((choice) => choice.value === value)?.label() ?? value
      );
    })
    .join(' · ');
}

/** Rules, the clock, and the player's private setup. */
function AgreedRows(props: Props): JSX.Element {
  const options = () => props.setup.options;
  const rules = (): FrameOptions | null => {
    const shown = options();
    return shown !== null && (shown.groups.length > 0 || shown.players !== null)
      ? shown
      : null;
  };
  return (
    <Show
      when={
        rules() !== null ||
        options()?.clock != null ||
        props.setup.privateSetup !== null
      }
    >
      <MenuSection title={<Trans>Game</Trans>}>
        <Show when={rules()}>
          {(shown) => (
            <MenuRow
              leading={<SlidersHorizontalIcon size={24} />}
              title={<Trans>Options</Trans>}
              value={optionsSummary(shown())}
              onClick={() => props.onOpen({ screen: 'options' })}
              dataSet={{ testid: 'play-bots-rules' }}
            />
          )}
        </Show>
        <Show when={options()?.clock}>
          {(clock) => (
            <MenuRow
              leading={<ClockIcon size={24} />}
              title={<Trans>Clock and sides</Trans>}
              value={
                <FrameClockWords
                  minutes={clock().minutes}
                  increment={clock().increment}
                />
              }
              onClick={() => props.onOpen({ screen: 'clock' })}
              dataSet={{ testid: 'play-bots-options' }}
            />
          )}
        </Show>
        <Show when={props.setup.privateSetup}>
          {(own) => (
            <MenuRow
              leading={<LockIcon size={24} />}
              title={<Trans>Your private setup</Trans>}
              caption={<Trans>Only you see it</Trans>}
              value={
                <Text
                  variant="inherit"
                  role="status"
                  dataSet={{ testid: 'play-bots-setup-status' }}
                >
                  <Show
                    when={own().complete}
                    fallback={
                      <Trans>
                        <VisuallyHidden>Your private setup is </VisuallyHidden>
                        incomplete<VisuallyHidden>.</VisuallyHidden>
                      </Trans>
                    }
                  >
                    <Trans>
                      <VisuallyHidden>Your private setup is </VisuallyHidden>
                      complete<VisuallyHidden>.</VisuallyHidden>
                    </Trans>
                  </Show>
                </Text>
              }
              onClick={() => props.onOpen({ screen: 'private-setup' })}
              dataSet={{ testid: 'play-bots-setup-open' }}
            />
          )}
        </Show>
      </MenuSection>
    </Show>
  );
}

/** The viewer is the only person at the table: a bot holds every other seat. */
function aloneWithBots(setup: FrameSetup): boolean {
  return setup.seats.every((seat) => seat.own || seat.holder.kind === 'bot');
}

/**
 * Play Bots' lobby. Every other seat is a bot, shown as the opponent to
 * face, with how strongly it plays chosen on its card. There is no
 * invitation and no open seat.
 * Alone with bots, Start is the one command: nobody else's readiness is
 * waited for, so the creator's own goes with it.
 */
export function PlayBotsSetupPlace(props: Props): JSX.Element {
  return (
    <FrameLobbyPage
      {...props}
      screenId="vs-bot-setup"
      dock={
        <FrameStartView
          start={props.setup.start}
          watching={props.setup.start.readiness === null}
          onChoose={props.onChoose}
          onReady={props.onReady}
          onStart={aloneWithBots(props.setup) ? props.onStartBots : undefined}
          offline={props.connection === 'needed'}
          onArrange={
            props.setup.privateSetup === null
              ? undefined
              : () => props.onOpen({ screen: 'private-setup' })
          }
        />
      }
    >
      {props.otherGame}
      <GameModeCard
        eyebrow={
          <>
            <Trans>Play against bots</Trans>
            {'\u00a0· '}
            <Text variant="inherit" testId="play-bots-unrated">
              <Trans>Unrated</Trans>
            </Text>
            <Show when={props.setup.options?.clock == null}>
              {'\u00a0· '}
              <FrameClockWords
                minutes={props.status?.minutes ?? 0}
                increment={props.status?.increment ?? 0}
              />
            </Show>
          </>
        }
        title={props.title}
        summary={props.goal}
        dataSet={{ testid: 'play-bots-mode' }}
      />
      <Show when={props.setup.viewerNotice}>
        {(text) => (
          <P tone="secondary" testId="play-bots-viewer">
            {text()}
          </P>
        )}
      </Show>
      <BotTable {...props} />
      <AgreedRows {...props} />
      <Show when={props.play.canCancel}>
        <GameActions sizing="fill">
          <Button
            title={<Trans>Cancel game</Trans>}
            variant="ghost"
            intent="danger"
            size="md"
            onClick={() => props.onConfirm('cancel')}
            dataSet={{ testid: 'play-bots-cancel' }}
          />
        </GameActions>
      </Show>
    </FrameLobbyPage>
  );
}
