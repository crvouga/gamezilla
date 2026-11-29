import { decodeLightCyclesPosition } from '@libs/light-cycles-shared-ts/light-cycles-position';
import type { LightCyclesState } from '@libs/light-cycles-shared-ts/light-cycles-state';
import { t } from '@lingui/core/macro';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import type {
  GameBoardProps,
  GameSimulationControls,
} from '@pkgs/turn-game-shared-ts/game-presentation';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { DirectionPad } from '@pkgs/ui-root-client-ts/direction-pad';
import { KeyHints } from '@pkgs/ui-root-client-ts/key-hints';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import { TextLink } from '@pkgs/ui-root-client-ts/text-link';
import {
  TrailArena,
  type TrailHeading,
} from '@pkgs/ui-root-client-ts/trail-arena';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { createMemo, createUniqueId, For, Show } from 'solid-js';
import {
  arenaDescription,
  arenaOverlay,
  awayOverlay,
  riderName,
  steeringOf,
  steeringText,
  trailCrashes,
  trailRiders,
} from './light-cycles-view';

export function decodeLightCycles(position: string): LightCyclesState | null {
  return decodeLightCyclesPosition(position);
}

function steer(
  controls: GameSimulationControls | undefined,
  state: LightCyclesState,
  side: GameSide,
  heading: TrailHeading
): void {
  controls?.onInput(side, { round: state.round, heading });
}

/**
 * Every rider's round wins and the round, for a listener: the eye reads
 * them from the players' strips (round wins) and the turn line (the
 * round), so they are not drawn a second time over the arena.
 */
function Scores(props: { state: LightCyclesState; testId: string }) {
  return (
    <VisuallyHidden>
      {/* By seat index: a new decoded state every tick reuses these nodes. */}
      <For keyed={false} each={props.state.riders}>
        {(rider, index) => (
          <Text
            variant="label"
            numeral
            testId={`${props.testId}-score-${rider().seat}`}
            dataSet={{
              score: String(props.state.scores[index] ?? 0),
              alive: String(rider().alive),
            }}
          >{t`${riderName(rider().seat)} ${props.state.scores[index] ?? 0}`}</Text>
        )}
      </For>
      <Text
        variant="caption"
        tone="secondary"
        testId={`${props.testId}-round`}
        dataSet={{
          round: String(props.state.round),
          phase: props.state.phase,
          target: String(props.state.targetScore),
        }}
      >{t`Round ${props.state.round} · first to ${props.state.targetScore}`}</Text>
    </VisuallyHidden>
  );
}

/**
 * How to steer, for a listener: by keys on a wide screen (keyboard first,
 * so no pad is drawn there), by swipe or the pad under the arena on a
 * phone. The eye reads it in the stage's one line; nothing is written
 * around the arena, so nothing there can move it.
 */
function SteeringHint(props: {
  id: string;
  sides: readonly GameSide[];
}): JSX.Element {
  const mode = useLayoutMode();
  return (
    <VisuallyHidden id={props.id}>
      <Show
        when={mode() === 'wide'}
        fallback={
          <Show
            when={props.sides.length > 1}
            fallback={
              <Trans>
                Swipe the arena or use the pad to steer. Avoid the edge and
                every trail. Keyboard: click or Tab to the arena, then use arrow
                keys or W, A, S and D.
              </Trans>
            }
          >
            <Trans>
              Swipe your half or use your pad. Avoid edges and trails. Keyboard:
              click or Tab to the arena. {riderName(props.sides[0]!)} uses arrow
              keys; {riderName(props.sides[1]!)} uses W, A, S and D.
            </Trans>
          </Show>
        }
      >
        <Show
          when={props.sides.length > 1}
          fallback={
            <Trans>
              Click the arena or Tab to it, then steer with arrow keys or W, A,
              S and D. You can also drag to steer. Avoid edges and trails.
            </Trans>
          }
        >
          <Trans>
            Focus the arena. {riderName(props.sides[0]!)} uses arrow keys;{' '}
            {riderName(props.sides[1]!)} uses W, A, S and D. Avoid the edge and
            every trail. You can also drag your half to steer.
          </Trans>
        </Show>
      </Show>
    </VisuallyHidden>
  );
}

/**
 * The keys at a glance, under a wide screen's arena (where no pad is
 * drawn), for a device that steers a rider: the arrow keys or W, A, S and
 * D; two riders on one keyboard, each rider's own keys. It shows for the
 * whole game, so the arena above never moves; a listener also has the
 * full words (`SteeringHint`). A device that steers no rider (watching,
 * riding from another device, the game over) keeps one line's room with
 * nothing in it, as a phone keeps a pad's.
 */
function SteeringKeys(props: {
  sides: readonly GameSide[];
  testId: string;
}): JSX.Element {
  const arrows = ['←', '↑', '→', '↓'];
  const letters = ['W', 'A', 'S', 'D'];
  return (
    <KeyHints
      hints={
        props.sides.length > 1
          ? [
              { keys: arrows, label: riderName(props.sides[0]!) },
              { keys: letters, label: riderName(props.sides[1]!) },
            ]
          : [
              { keys: arrows, label: t`or` },
              { keys: letters, label: t`steer` },
            ]
      }
      concealed={props.sides.length === 0}
      testId={`${props.testId}-steering-keys`}
    />
  );
}

/**
 * A phone's thumb pad per rider this device steers, under the arena. A
 * rider that cannot steer now (crashed, between rounds, away) keeps its
 * pad's room with nothing in it, and a device that steers no rider keeps
 * one pad's room, so the arena above never moves as the game goes on.
 */
function Pads(props: {
  state: LightCyclesState;
  board: GameBoardProps;
  steerable: (side: GameSide) => boolean;
}): JSX.Element {
  const mode = useLayoutMode();
  const sides = () => [...(props.board.simulation?.sides ?? [])].reverse();
  return (
    <Show when={mode() !== 'wide'}>
      <StackHorizontal gap="lg" justify="center" wrap>
        <Show when={sides().length === 0}>
          <DirectionPad
            size="sm"
            layout="arrows"
            concealed
            labels={{ up: '', right: '', down: '', left: '' }}
            disabled
            onDirection={() => undefined}
            testId={`${props.board.testId}-idle-pad`}
          />
        </Show>
        <For each={sides()}>
          {(side) => (
            <StackVertical gap="xs" align="center">
              {/* One pad is the person's own rider, named above the arena;
                  pads for two riders on one device say whose each is. */}
              <Show when={(props.board.simulation?.sides.length ?? 0) > 1}>
                <Text variant="label">{riderName(side)}</Text>
              </Show>
              <DirectionPad
                size="sm"
                // The arrow keys' T, a row shorter than a cross, so the
                // arena keeps more of a phone's screen.
                layout="arrows"
                labels={{
                  up: t`Steer ${riderName(side)} up`,
                  right: t`Steer ${riderName(side)} right`,
                  down: t`Steer ${riderName(side)} down`,
                  left: t`Steer ${riderName(side)} left`,
                }}
                disabled={!props.steerable(side)}
                concealed={!props.steerable(side)}
                onDirection={(heading) =>
                  steer(props.board.simulation, props.state, side, heading)
                }
                testId={`${props.board.testId}-${side}-pad`}
              />
            </StackVertical>
          )}
        </For>
      </StackHorizontal>
    </Show>
  );
}

function Arena(props: {
  state: LightCyclesState;
  board: GameBoardProps;
}): JSX.Element {
  const instructionsId = createUniqueId();
  const statusId = createUniqueId();
  const descriptionId = createUniqueId();
  const mode = useLayoutMode();
  const controlled = () => props.board.simulation?.sides ?? [];
  const steering = (side: GameSide | undefined) =>
    steeringOf(props.state, props.board.simulation, side);
  const steerable = (side: GameSide) =>
    steering(side) === 'riding' || steering(side) === 'countdown';
  // The person's own rider, steered here or from another of their devices.
  const primary = () =>
    controlled()[0] ?? props.board.simulation?.elsewhere?.[0];
  const ownSteering = () => steering(primary());
  const canSteerHere = () => controlled().some(steerable);
  // The game is away: the arena dims and says so where the player looks.
  const away = () =>
    props.board.simulation?.stale === true ||
    props.board.simulation?.paused === true;
  return (
    // A phone's stage runs edge to edge: the arena keeps the seat chips'
    // inset above it, so its walls and focus ring are never cut by the
    // screen's edge.
    <StackVertical
      gap="md"
      paddingX={mode() === 'wide' ? undefined : 'sm'}
      testId={props.board.testId}
    >
      <Scores state={props.state} testId={props.board.testId} />
      <VisuallyHidden>
        <P id={descriptionId} testId={`${props.board.testId}-description`}>
          {arenaDescription(props.state, controlled())}
        </P>
      </VisuallyHidden>
      {/* The eye reads the round, who it rides and a round's result in the
          stage's one line (the board session's `line`); a listener hears
          them here. */}
      <VisuallyHidden>
        <P
          id={statusId}
          role="status"
          testId={`${props.board.testId}-status`}
          dataSet={{ steering: ownSteering() }}
        >
          <Show
            when={
              props.state.phase === 'round-over' ||
              props.state.phase === 'completed'
            }
            fallback={
              controlled().length > 1
                ? controlled()
                    .map((side) => steeringText(steering(side), side))
                    .join(' ')
                : steeringText(ownSteering(), primary())
            }
          >
            <Text variant="bodyBold" testId={`${props.board.testId}-result`}>
              {arenaOverlay(props.state)?.title}
            </Text>{' '}
            <Text variant="caption">{arenaOverlay(props.state)?.detail}</Text>
          </Show>
        </P>
      </VisuallyHidden>
      <TrailArena
        round={props.state.round}
        inspectable={ownSteering() === 'watching' && !away()}
        touchRegions={
          controlled().length === 2 && controlled().some(steerable)
            ? [
                t`Left: ${riderName(controlled()[1]!)}`,
                t`Right: ${riderName(controlled()[0]!)}`,
              ]
            : undefined
        }
        width={props.state.width}
        height={props.state.height}
        cells={props.state.trails}
        riders={trailRiders(props.state, controlled())}
        crashes={trailCrashes(props.state)}
        overlay={
          away()
            ? awayOverlay()
            : props.state.phase === 'countdown'
              ? arenaOverlay(props.state)
              : undefined
        }
        dimmed={away()}
        enabled={canSteerHere()}
        onDirection={(heading, slot) => {
          const side = controlled()[slot];
          if (side !== undefined && steerable(side))
            steer(props.board.simulation, props.state, side, heading);
        }}
        label={t`Light Cycles arena`}
        // A phone's cells are small: its heads are drawn larger.
        heads={mode() === 'wide' ? 'regular' : 'large'}
        instructionsId={`${canSteerHere() ? instructionsId : statusId} ${descriptionId}`}
        testId={`${props.board.testId}-arena`}
      />
      {/* A phone's thumb pad sits right under the arena, where the thumb
          is. */}
      <Pads state={props.state} board={props.board} steerable={steerable} />
      <Show when={mode() === 'wide'}>
        <SteeringKeys sides={controlled()} testId={props.board.testId} />
      </Show>
      <Show when={canSteerHere()}>
        <SteeringHint id={instructionsId} sides={controlled()} />
      </Show>
    </StackVertical>
  );
}

/**
 * The Light Cycles arena as a person sees it: the arena with every trail
 * and crash, the round's count over it, and under it a direction pad per
 * rider this device steers. The stage around it names the riders with
 * their round wins and says the round, who rides and a round's result in
 * its one line; a listener hears the scores and their own steering here. Everything comes from the position and
 * the simulation controls; `LightCyclesBoard` adds the sounds.
 */
export function LightCyclesBoardView(props: GameBoardProps): JSX.Element {
  const state = createMemo(() => decodeLightCycles(props.position));
  return (
    <Show
      when={state()}
      fallback={
        // The way back leads, on a warning surface, ahead of the quiet
        // game actions below the board.
        <Notice
          tone="warning"
          dataSet={{ testid: `${props.testId}-unreadable` }}
        >
          <StackVertical gap="sm">
            <P role="alert">
              <Trans>
                This game cannot be shown by this app. Check your app version,
                install an available update, then reopen this game.
              </Trans>
            </P>
            <TextLink
              href="/more/about"
              variant="standalone"
              testId={`${props.testId}-app-info`}
            >
              <Trans>Check app version</Trans>
            </TextLink>
          </StackVertical>
        </Notice>
      }
    >
      {(game) => <Arena state={game()} board={props} />}
    </Show>
  );
}
