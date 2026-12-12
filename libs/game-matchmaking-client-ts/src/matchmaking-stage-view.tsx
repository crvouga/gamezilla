import { createRailCommands } from '@libs/game-session-client-ts/use-rail-commands';
import { t } from '@lingui/core/macro';
import { GameActionBar } from '@pkgs/game-ui-client-ts/game-action-bar';
import { GameActionButton } from '@pkgs/game-ui-client-ts/game-action-button';
import { GameActions, GameSection } from '@pkgs/game-ui-client-ts/game-section';
import { FixedGameSession } from '@pkgs/game-ui-client-ts/game-session-layout';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { useSpaceSessionStatus } from '@pkgs/space-ui-client-ts/space-shell';
import { Button } from '@pkgs/ui-root-client-ts/button';
import {
  ArrowLeftRightIcon,
  CheckIcon,
  EllipsisIcon,
  FlagIcon,
  Gamepad2Icon,
  HistoryIcon,
  ListIcon,
  RefreshCwIcon,
  XIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import type { MultiplayerBoardSlot } from './matchmaking-screen-view';
import type {
  MultiplayerGameCommands,
  MultiplayerGameView,
} from './multiplayer-game-view';
import { MultiplayerMoveList } from './multiplayer-move-list';
import {
  type MultiplayerPlaceFrame,
  MultiplayerStagePlace,
} from './multiplayer-place-frame';
import type { MultiplayerPlace, MultiplayerStage } from './multiplayer-places';

type PlayProps = MultiplayerPlaceFrame & {
  readonly title: string;
  readonly menuOpen: boolean;
  readonly onBrowse: () => void;
  /** The seats around the board on the live position, with its information. */
  readonly board: MultiplayerBoardSlot | undefined;
  /** The line that says whose turn it is. */
  readonly status: JSX.Element;
  /** A refused move, drawn on the board. */
  readonly actionFeedback?: JSX.Element;
  readonly game: MultiplayerGameView;
  readonly commands: MultiplayerGameCommands;
  readonly onOpen: (place: MultiplayerPlace) => void;
  /**
   * No connection: offering a draw and resigning stay in their places, held
   * back, as the game-session stage holds them, under the line that says why.
   */
  readonly offline?: boolean | undefined;
};

export function multiplayerHasCommands(
  game: MultiplayerGameView,
  stage: MultiplayerStage
): boolean {
  return (
    game.leave !== null ||
    game.draw === 'offer' ||
    game.draw === 'offered' ||
    game.flip !== null ||
    (stage === 'playing' && game.moves !== null)
  );
}

/** The one way to the game's commands, where there are any. */
export function MultiplayerCommandsControl(props: {
  readonly game: MultiplayerGameView;
  readonly stage: MultiplayerStage;
  readonly onOpen: (place: MultiplayerPlace) => void;
}): JSX.Element {
  return (
    <Show when={multiplayerHasCommands(props.game, props.stage)}>
      <Button
        title={<Trans>Game menu</Trans>}
        variant="outline"
        intent="neutral"
        icon={EllipsisIcon}
        onClick={() => props.onOpen({ screen: 'commands' })}
        dataSet={{ testid: 'multiplayer-open-commands' }}
      />
    </Show>
  );
}

function DrawAcceptAction(props: PlayProps): JSX.Element {
  return (
    <Show when={props.game.draw === 'answer'}>
      <GameActionButton
        operation={props.commands.acceptDraw}
        icon={CheckIcon}
        variant="solid"
        title={
          <Trans>
            Accept<VisuallyHidden> the multiplayer draw</VisuallyHidden>
          </Trans>
        }
        dataSet={{ testid: 'multiplayer-accept-draw' }}
      />
    </Show>
  );
}

function DrawDeclineAction(props: PlayProps): JSX.Element {
  return (
    <Show when={props.game.draw === 'answer'}>
      <GameActionButton
        operation={props.commands.declineDraw}
        icon={XIcon}
        title={
          <Trans>
            Decline<VisuallyHidden> the multiplayer draw</VisuallyHidden>
          </Trans>
        }
        dataSet={{ testid: 'multiplayer-decline-draw' }}
      />
    </Show>
  );
}

function DrawOfferedAction(props: PlayProps): JSX.Element {
  return (
    <Show when={props.game.draw === 'offered'}>
      <Button
        icon={CheckIcon}
        variant="outline"
        intent="neutral"
        disabled
        title={
          <Show
            when={props.game.drawVotes}
            fallback={<Trans>Draw offered</Trans>}
          >
            {(votes) => (
              <Trans>
                Draw offered ({votes().agreed}/{votes().total})
              </Trans>
            )}
          </Show>
        }
        dataSet={{ testid: 'multiplayer-draw-offered' }}
      />
    </Show>
  );
}

type QuickProps = PlayProps & { readonly menu: boolean };

function OfferDrawAction(props: QuickProps): JSX.Element {
  return (
    <Show when={props.game.draw === 'offer'}>
      <GameActionButton
        operation={props.commands.offerDraw}
        icon={ArrowLeftRightIcon}
        title={
          <Trans>
            Offer<VisuallyHidden> a multiplayer</VisuallyHidden> draw
          </Trans>
        }
        disabled={props.offline === true}
        dataSet={{
          testid: props.menu
            ? 'multiplayer-offer-draw-now'
            : 'multiplayer-offer-draw',
        }}
      />
    </Show>
  );
}

function QuickCommands(props: QuickProps): JSX.Element {
  return (
    <>
      <OfferDrawAction {...props} />
      <DrawOfferedAction {...props} />
      <Show
        when={
          props.game.draw === 'answer' && props.menu ? null : props.game.leave
        }
      >
        {(leave) => (
          <Button
            title={
              <Show
                when={leave() === 'abort'}
                fallback={
                  <Trans>
                    Resign<VisuallyHidden> the multiplayer game</VisuallyHidden>
                  </Trans>
                }
              >
                <Trans>
                  Abort<VisuallyHidden> the multiplayer game</VisuallyHidden>
                </Trans>
              </Show>
            }
            icon={leave() === 'abort' ? XIcon : FlagIcon}
            variant="outline"
            intent={props.offline === true ? 'neutral' : 'danger'}
            disabled={props.offline === true}
            onClick={() => props.commands.ask(leave())}
            dataSet={{
              testid: props.menu
                ? 'multiplayer-leave-now'
                : 'multiplayer-' + leave(),
              leave: leave(),
            }}
          />
        )}
      </Show>
    </>
  );
}

function allMovesLink(props: PlayProps) {
  return (props.game.moves?.moves.length ?? 0) > 0
    ? {
        label: <Trans>All moves</Trans>,
        testId: 'multiplayer-all-moves',
        onPress: () => props.onOpen({ screen: 'moves' }),
      }
    : undefined;
}

function matchChoices(game: MultiplayerGameView, slots: number) {
  const answering = game.draw === 'answer';
  const used = answering
    ? 2
    : Number(game.draw !== 'none') + Number(!!game.leave);
  const tools = [
    ...(game.flip ? ['flip'] : []),
    ...(game.moves ? ['moves'] : []),
    'browse',
  ];
  const menu = slots < used + tools.length + Number(answering && !!game.leave);
  return {
    menu,
    direct: tools.slice(0, Math.max(0, slots - used - Number(menu))),
  };
}

function MatchCommandBar(props: PlayProps): JSX.Element {
  const rail = createRailCommands();
  const choices = () =>
    matchChoices(props.game, props.menuOpen ? 0 : rail.slots());
  return (
    <GameActionBar
      aria-label={t`Game actions`}
      items={[]}
      width="content"
      dataSet={{ answering: String(props.game.draw === 'answer') }}
    >
      <DrawAcceptAction {...props} />
      <DrawDeclineAction {...props} />
      <Show when={choices().direct.includes('flip')}>
        <Button
          title={<Trans>Flip board</Trans>}
          icon={RefreshCwIcon}
          variant="outline"
          intent="neutral"
          aria-pressed={props.game.flip?.flipped}
          onClick={props.commands.flip}
          dataSet={{ testid: 'multiplayer-flip-board' }}
        />
      </Show>
      <Show when={choices().direct.includes('moves')}>
        <Button
          title={<Trans>Moves</Trans>}
          icon={ListIcon}
          variant="outline"
          intent="neutral"
          onClick={() => props.onOpen({ screen: 'moves' })}
          dataSet={{ testid: 'multiplayer-open-moves' }}
        />
      </Show>
      <Show when={choices().direct.includes('browse')}>
        <Button
          title={<Trans>Games</Trans>}
          icon={Gamepad2Icon}
          variant="outline"
          intent="neutral"
          onClick={props.onBrowse}
          dataSet={{ testid: 'multiplayer-browse-games' }}
        />
      </Show>
      <QuickCommands {...props} menu={choices().menu} />
      <Show when={choices().menu}>
        <MultiplayerCommandsControl
          game={props.game}
          stage={props.stage}
          onOpen={props.onOpen}
        />
      </Show>
    </GameActionBar>
  );
}

function MatchHistory(props: PlayProps): JSX.Element {
  return (
    <Show when={props.game.moves}>
      {(moves) => (
        <GameSection
          title={<Trans>Moves</Trans>}
          footer={
            <GameActions>
              <Button
                title={<Trans>Review moves</Trans>}
                icon={HistoryIcon}
                variant="outline"
                intent="neutral"
                size="sm"
                onClick={() => props.onOpen({ screen: 'moves' })}
                dataSet={{ testid: 'multiplayer-review-jump' }}
              />
            </GameActions>
          }
        >
          <MultiplayerMoveList
            moves={moves()}
            perTurn={props.game.players}
            onChoose={(ply) => {
              props.commands.chooseMove(ply);
              props.onOpen({ screen: 'moves' });
            }}
          />
        </GameSection>
      )}
    </Show>
  );
}

export function MatchmakingStageView(props: PlayProps): JSX.Element {
  const device = useSpaceSessionStatus();
  return (
    <MultiplayerStagePlace {...props} title={props.title}>
      <FixedGameSession
        dataSet={{
          'bottom-actions': '',
          'can-flip': String(props.game.flip !== null),
        }}
        notices={props.notices}
        status={device?.readOnly ? undefined : props.status}
        allMoves={device?.readOnly ? undefined : allMovesLink(props)}
        actions={device?.readOnly ? undefined : <MatchCommandBar {...props} />}
        history={<MatchHistory {...props} />}
      >
        {(information) =>
          props.board?.({
            information,
            feedback: props.actionFeedback,
          }) ?? information
        }
      </FixedGameSession>
    </MultiplayerStagePlace>
  );
}
