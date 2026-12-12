import {
  courseLayout,
  GATES,
} from '@libs/light-cycles-shared-ts/light-cycles-course';
import type { LightCyclesState } from '@libs/light-cycles-shared-ts/light-cycles-state';
import { t } from '@lingui/core/macro';
import { present } from '@pkgs/assert-root-shared-ts/present';

import {
  TrailArena,
  type TrailHeading,
  type TrailOverlay,
} from '@pkgs/game-board-ui-client-ts/trail-arena';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import type {
  GameBoardProps,
  GameSimulationControls,
} from '@pkgs/turn-game-shared-ts/game-presentation';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { type KeyHint, KeyHints } from '@pkgs/ui-root-client-ts/key-hints';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import { TextLink } from '@pkgs/ui-root-client-ts/text-link';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { createMemo, createUniqueId, For, Show } from 'solid-js';
import { decodeLightCycles } from './light-cycles-decode';
import {
  lightCyclesCameraPreference,
  lightCyclesRiderSizePreference,
  lightCyclesTurnPreviewPreference,
} from './light-cycles-preferences';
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

type ArenaProps = {
  readonly state: LightCyclesState;
  readonly board: GameBoardProps;
};

function steer(
  controls: GameSimulationControls | undefined,
  state: LightCyclesState,
  side: GameSide,
  heading: TrailHeading
): void {
  controls?.onInput(side, { round: state.round, heading });
}

function isSteerable(
  state: LightCyclesState,
  simulation: GameSimulationControls | undefined,
  side: GameSide
): boolean {
  const steering = steeringOf(state, simulation, side);
  return steering === 'riding' || steering === 'countdown';
}

function primarySide(
  simulation: GameSimulationControls | undefined,
  controlled: readonly GameSide[]
): GameSide | undefined {
  return controlled[0] ?? simulation?.elsewhere?.[0];
}

function isAway(simulation: GameSimulationControls | undefined): boolean {
  return simulation?.stale === true || simulation?.paused === true;
}

function steerSlot(props: ArenaProps, slot: number, heading: TrailHeading) {
  const simulation = props.board.simulation;
  const side = simulation?.sides[slot];
  if (side !== undefined && isSteerable(props.state, simulation, side))
    steer(simulation, props.state, side, heading);
}

function touchRegionLabels(
  controlled: readonly GameSide[],
  steerable: (side: GameSide) => boolean
): readonly [string, string] | undefined {
  if (controlled.length !== 2 || !controlled.some(steerable)) return undefined;
  return [
    t`Left: ${riderName(present(controlled[1], 'second steering side'))}`,
    t`Right: ${riderName(present(controlled[0], 'first steering side'))}`,
  ];
}

function trailOverlay(
  state: LightCyclesState,
  away: boolean
): TrailOverlay | undefined {
  if (away) return awayOverlay();
  return state.phase === 'countdown' ? arenaOverlay(state) : undefined;
}

function steeringSummary(
  state: LightCyclesState,
  simulation: GameSimulationControls | undefined,
  controlled: readonly GameSide[]
): string {
  if (controlled.length > 1)
    return controlled
      .map((side) => steeringText(steeringOf(state, simulation, side), side))
      .join(' ');
  const primary = primarySide(simulation, controlled);
  return steeringText(steeringOf(state, simulation, primary), primary);
}

function Scores(props: { state: LightCyclesState; testId: string }) {
  return (
    <VisuallyHidden>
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
      >
        {props.state.overtime
          ? t`Round ${props.state.round} · lead by two`
          : t`Round ${props.state.round} · first to ${props.state.targetScore}`}
      </Text>
    </VisuallyHidden>
  );
}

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
                Swipe the arena or tap toward your turn. Avoid solid walls and
                every trail. Keyboard: click or Tab to the arena, then use arrow
                keys or W, A, S and D.
              </Trans>
            }
          >
            <Trans>
              Swipe your half. Avoid solid walls and trails. Keyboard: click or
              Tab to the arena.{' '}
              {riderName(present(props.sides[0], 'first steering side'))} uses
              arrow keys;{' '}
              {riderName(present(props.sides[1], 'second steering side'))} uses
              W, A, S and D.
            </Trans>
          </Show>
        }
      >
        <Show
          when={props.sides.length > 1}
          fallback={
            <Trans>
              Click the arena or Tab to it, then steer with arrow keys or W, A,
              S and D. You can also drag to steer. Avoid solid walls and trails.
            </Trans>
          }
        >
          <Trans>
            Focus the arena.{' '}
            {riderName(present(props.sides[0], 'first steering side'))} uses
            arrow keys;{' '}
            {riderName(present(props.sides[1], 'second steering side'))} uses W,
            A, S and D. Avoid solid walls and every trail. You can also drag
            your half to steer.
          </Trans>
        </Show>
      </Show>
    </VisuallyHidden>
  );
}

const STEERING_KEYS = [
  ['←', '↑', '→', '↓'],
  ['W', 'A', 'S', 'D'],
] as const;

function sharedKeyHints(
  sides: readonly GameSide[],
  steerable: (side: GameSide) => boolean
): readonly KeyHint[] {
  const riding = sides.some(steerable);
  return sides.flatMap((side, index) => {
    const keys = STEERING_KEYS[index];
    return keys !== undefined && (steerable(side) || !riding)
      ? [{ keys, label: riderName(side) }]
      : [];
  });
}

function SteeringKeys(props: {
  sides: readonly GameSide[];
  steerable: (side: GameSide) => boolean;
  testId: string;
}): JSX.Element {
  return (
    <KeyHints
      hints={
        props.sides.length > 1
          ? sharedKeyHints(props.sides, props.steerable)
          : [
              { keys: STEERING_KEYS[0], label: t`or` },
              { keys: STEERING_KEYS[1], label: t`steer` },
            ]
      }
      concealed={!props.sides.some(props.steerable)}
      testId={`${props.testId}-steering-keys`}
    />
  );
}

function ArenaStatus(props: ArenaProps & { readonly id: string }): JSX.Element {
  const controlled = () => props.board.simulation?.sides ?? [];
  const ownSteering = () =>
    steeringOf(
      props.state,
      props.board.simulation,
      primarySide(props.board.simulation, controlled())
    );
  return (
    <VisuallyHidden>
      <P
        id={props.id}
        role="status"
        testId={`${props.board.testId}-status`}
        dataSet={{ steering: ownSteering() }}
      >
        <Show
          when={
            !isAway(props.board.simulation) &&
            (props.state.phase === 'round-over' ||
              props.state.phase === 'completed')
          }
          fallback={steeringSummary(
            props.state,
            props.board.simulation,
            controlled()
          )}
        >
          <Text variant="bodyBold" testId={`${props.board.testId}-result`}>
            {arenaOverlay(props.state)?.title}
          </Text>{' '}
          <Text variant="caption">{arenaOverlay(props.state)?.detail}</Text>
        </Show>
      </P>
    </VisuallyHidden>
  );
}

function headSize(size: string, mode: string): 'regular' | 'large' {
  if (size === 'regular' || size === 'large') return size;
  return mode === 'wide' ? 'regular' : 'large';
}

function arenaPreferences() {
  return {
    camera: lightCyclesCameraPreference.use(),
    riderSize: lightCyclesRiderSizePreference.use(),
    turnPreview: lightCyclesTurnPreviewPreference.use(),
  };
}

function gestureHint(wide: boolean, steering: boolean) {
  if (wide)
    return steering
      ? t`Drag to steer · Click a rider to follow or release`
      : t`Click a rider to follow or release`;
  return steering
    ? t`Swipe to steer · Tap a rider to follow or release`
    : t`Tap a rider to follow or release`;
}

function Arena(props: ArenaProps): JSX.Element {
  const instructionsId = createUniqueId();
  const statusId = createUniqueId();
  const descriptionId = createUniqueId();
  const mode = useLayoutMode();
  const view = arenaPreferences();
  const controlled = () => props.board.simulation?.sides ?? [];
  const steerable = (side: GameSide) =>
    isSteerable(props.state, props.board.simulation, side);
  const canSteerHere = () => controlled().some(steerable);
  const away = () => isAway(props.board.simulation);
  return (
    <StackVertical gap="md" testId={props.board.testId}>
      <Scores state={props.state} testId={props.board.testId} />
      <VisuallyHidden>
        <P id={descriptionId} testId={`${props.board.testId}-description`}>
          {arenaDescription(props.state, controlled())}
        </P>
      </VisuallyHidden>
      <ArenaStatus id={statusId} state={props.state} board={props.board} />
      <TrailArena
        round={props.state.round}
        touchRegions={touchRegionLabels(controlled(), steerable)}
        width={props.state.width}
        height={props.state.height}
        cells={props.state.trails}
        barriers={courseLayout(props.state)?.blocks}
        gates={props.state.gates ? GATES : undefined}
        riders={trailRiders(props.state, controlled(), view.turnPreview())}
        crashes={trailCrashes(props.state)}
        overlay={trailOverlay(props.state, away())}
        dimmed={away()}
        enabled={canSteerHere()}
        onDirection={(heading, slot) => steerSlot(props, slot, heading)}
        label={t`Light Cycles arena`}
        heads={headSize(view.riderSize(), mode())}
        camera={view.camera() === 'arena' ? 'arena' : 'follow'}
        instructionsId={`${canSteerHere() ? instructionsId : statusId} ${descriptionId}`}
        testId={`${props.board.testId}-arena`}
      />
      <Text variant="caption" tone="secondary" align="center">
        {gestureHint(mode() === 'wide', canSteerHere())}
      </Text>
      <Show when={mode() === 'wide'}>
        <SteeringKeys
          sides={controlled()}
          steerable={steerable}
          testId={props.board.testId}
        />
      </Show>
      <Show when={canSteerHere()}>
        <SteeringHint id={instructionsId} sides={controlled()} />
      </Show>
    </StackVertical>
  );
}

/**
 * The Light Cycles arena as a person sees it: the arena with every trail
 * and crash, direct steering and a camera on each rider. The stage around it names the riders with
 * their round wins and says the round, who rides and a round's result in
 * its one line; a listener hears the scores and their own steering here. Everything comes from the position and
 * the simulation controls.
 */
export function LightCyclesBoardView(props: GameBoardProps): JSX.Element {
  const state = createMemo(() => decodeLightCycles(props.position));
  return (
    <Show
      when={state()}
      fallback={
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
