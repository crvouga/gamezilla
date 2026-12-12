import { t } from '@lingui/core/macro';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import {
  ArrowLeftRightIcon,
  FlagIcon,
  Gamepad2Icon,
  ListIcon,
  RefreshCwIcon,
  XIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { ResponsiveSurface } from '@pkgs/ui-root-client-ts/responsive-surface';
import { Spinner } from '@pkgs/ui-root-client-ts/spinner';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { createSignal, Show } from 'solid-js';
import type {
  MultiplayerGameCommands,
  MultiplayerGameView,
} from './multiplayer-game-view';
import type { MultiplayerPlaceFrame } from './multiplayer-place-frame';
import type { MultiplayerPlace } from './multiplayer-places';

type CommandsProps = MultiplayerPlaceFrame & {
  readonly game: MultiplayerGameView;
  readonly commands: MultiplayerGameCommands;
  readonly onOpen: (place: MultiplayerPlace) => void;
  /** Returns to the game. */
  readonly onBack: () => void;
  readonly onBrowse: () => void;
  /** No connection: draw, resign and abort stay held back. */
  readonly offline?: boolean | undefined;
};

function useSending(onAccepted: () => void) {
  const [sending, setSending] = createSignal(false);
  const send = (operation: () => Promise<void>): void => {
    if (sending()) return;
    setSending(true);
    void operation()
      .then(onAccepted, () => undefined)
      .finally(() => setSending(false));
  };
  return { sending, send };
}

function LeaveRows(
  props: CommandsProps & { readonly busy: boolean }
): JSX.Element {
  return (
    <Show when={props.game.leave}>
      {(leave) => (
        <MenuSection>
          <Show
            when={leave() === 'resign'}
            fallback={
              <MenuRow
                leading={<XIcon size="md" />}
                title={
                  <Trans>
                    Abort<VisuallyHidden> the multiplayer game</VisuallyHidden>
                  </Trans>
                }
                caption={<Trans>No result and no rating change.</Trans>}
                tone="destructive"
                hideChevron
                disabled={props.busy || props.offline === true}
                onClick={() => props.commands.ask('abort')}
                dataSet={{ testid: 'multiplayer-abort' }}
              />
            }
          >
            <MenuRow
              leading={<FlagIcon size="md" />}
              title={
                <Trans>
                  Resign<VisuallyHidden> multiplayer game</VisuallyHidden>
                </Trans>
              }
              caption={<Trans>Ends the game now.</Trans>}
              tone="destructive"
              hideChevron
              disabled={props.busy || props.offline === true}
              onClick={() => props.commands.ask('resign')}
              dataSet={{ testid: 'multiplayer-resign' }}
            />
          </Show>
        </MenuSection>
      )}
    </Show>
  );
}

function BoardRows(
  props: CommandsProps & { readonly busy: boolean }
): JSX.Element {
  return (
    <>
      <Show when={props.game.flip}>
        {(flip) => (
          <MenuRow
            leading={<RefreshCwIcon size="md" />}
            iconTone="info"
            title={<Trans>Flip board</Trans>}
            value={
              <Show when={flip().flipped} fallback={<Trans>Your side</Trans>}>
                <Trans>Other side</Trans>
              </Show>
            }
            hideChevron
            disabled={props.busy}
            onClick={() => {
              props.commands.flip();
              props.onBack();
            }}
            dataSet={{ testid: 'multiplayer-flip-board' }}
          />
        )}
      </Show>
      <Show when={props.stage === 'playing' && props.game.moves}>
        {(moves) => (
          <MenuRow
            leading={<ListIcon size="md" />}
            iconTone="info"
            title={<Trans>Review moves</Trans>}
            value={moves().moves.length}
            disabled={props.busy}
            onClick={() => props.onOpen({ screen: 'moves' })}
            dataSet={{ testid: 'multiplayer-open-moves' }}
          />
        )}
      </Show>
    </>
  );
}

function DrawRows(
  props: CommandsProps & { readonly draw: ReturnType<typeof useSending> }
): JSX.Element {
  return (
    <>
      <Show when={props.game.draw === 'offer'}>
        <MenuRow
          leading={<ArrowLeftRightIcon size="md" />}
          iconTone="success"
          title={
            <Trans>
              Offer a<VisuallyHidden> multiplayer</VisuallyHidden> draw
            </Trans>
          }
          trailing={
            props.draw.sending() ? (
              <Spinner size="sm" label={t`Sending`} />
            ) : undefined
          }
          hideChevron
          disabled={props.draw.sending() || props.offline === true}
          onClick={() => props.draw.send(props.commands.offerDraw)}
          dataSet={{ testid: 'multiplayer-offer-draw' }}
        />
      </Show>
      <Show when={props.game.draw === 'offered'}>
        <MenuRow
          leading={<ArrowLeftRightIcon size="md" />}
          iconTone="success"
          title={<Trans>Draw offered</Trans>}
          caption={
            <Show
              when={props.game.drawVotes}
              fallback={<Trans>Waiting for your opponent to answer.</Trans>}
            >
              {(votes) => (
                <Trans>
                  {votes().agreed} of {votes().total} players agreed.
                </Trans>
              )}
            </Show>
          }
          hideChevron
          disabled
          dataSet={{ testid: 'multiplayer-draw-offered-row' }}
        />
      </Show>
    </>
  );
}

/**
 * The matched game's commands, one row each: offering a draw, turning the
 * board around, stepping through the moves, then, apart, the one that ends
 * the game. A row that sends a command shows it going and returns to the
 * game once it is accepted.
 */
export function MultiplayerCommandsView(props: CommandsProps): JSX.Element {
  const draw = useSending(() => props.onBack());
  const reviewable = () =>
    props.stage === 'playing' && props.game.moves !== null;
  return (
    <ResponsiveSurface
      visible
      onClose={() => props.onBack()}
      title={<Trans>Game menu</Trans>}
      size="small"
      closeDataSet={{ testid: 'multiplayer-commands-close' }}
      dataSet={{ screen: 'matchmaking-stage-menu' }}
    >
      <StackVertical gap="md">
        <Show
          when={
            props.game.draw === 'offer' ||
            props.game.draw === 'offered' ||
            props.game.flip !== null ||
            reviewable()
          }
        >
          <MenuSection>
            <DrawRows {...props} draw={draw} />
            <BoardRows {...props} busy={draw.sending()} />
          </MenuSection>
        </Show>
        <Show when={props.game.leave !== null}>
          <MenuSection>
            <MenuRow
              leading={<Gamepad2Icon size="md" />}
              iconTone="brand"
              title={<Trans>Game choices</Trans>}
              caption={<Trans>Keep this game to return to later.</Trans>}
              disabled={draw.sending()}
              onClick={props.onBrowse}
              dataSet={{ testid: 'multiplayer-browse-games' }}
            />
          </MenuSection>
        </Show>
        <LeaveRows {...props} busy={draw.sending()} />
      </StackVertical>
    </ResponsiveSurface>
  );
}
