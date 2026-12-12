import { t } from '@lingui/core/macro';
import { GameActionButton } from '@pkgs/game-ui-client-ts/game-action-button';
import { GameLobbyDock } from '@pkgs/game-ui-client-ts/game-lobby';
import { GameOptionField } from '@pkgs/game-ui-client-ts/game-option-field';
import {
  GameActions,
  GameSection,
} from '@pkgs/game-ui-client-ts/game-section';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { ResponsiveSurface } from '@pkgs/ui-root-client-ts/responsive-surface';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import { TextInput } from '@pkgs/ui-root-client-ts/text-input';
import type { JSX } from '@solidjs/web';
import { createSignal, Match, Show, Switch, untrack } from 'solid-js';
import {
  createFrameChoices,
  FrameChoiceRow,
  type FrameChoices,
} from './game-frame-choice';
import { GameFrameOptions } from './game-frame-options';
import type { FrameOptions } from './game-frame-view-types';
import type { FramePlaceProps } from './game-session-screen-view';

type Props = FramePlaceProps;

/**
 * The game's own options: its player count (shown, not changed: each count
 * is its own game) and the options its frame declares. The host changes
 * them, each change sent as it is made; everyone else reads them.
 */
function FrameOptionsSection(props: {
  readonly options: FrameOptions;
  readonly onChoose: Props['onChoose'];
}): JSX.Element {
  return (
    <GameSection
      title={<Trans>Options</Trans>}
      dataSet={{ testid: 'game-session-setup-options' }}
    >
      <StackVertical gap="md">
        <P variant="caption" tone="secondary">
          <Show
            when={props.options.editable}
            fallback={<Trans>The host chooses these.</Trans>}
          >
            <Trans>Each change is saved as you make it.</Trans>
          </Show>
        </P>
        <Show when={props.options.players}>
          {(players) => (
            <StackVertical gap="none">
              <GameOptionField
                kind="count"
                label={t`Players`}
                readOnly
                value={players().count}
                min={players().min}
                max={players().max}
                onChange={() => undefined}
                dataSet={{ testid: 'game-session-players' }}
              />
              <P variant="caption" tone="secondary">
                <Trans>Players are set by the seats in setup.</Trans>
              </P>
            </StackVertical>
          )}
        </Show>
        <GameFrameOptions
          options={props.options.groups}
          position={props.options.position}
          editable={props.options.editable}
          apply={(choice) => props.onChoose({ operation: 'rules', choice })}
        />
      </StackVertical>
    </GameSection>
  );
}

function ClockTimeFields(props: {
  readonly minutes: string;
  readonly increment: string;
  readonly onMinutes: (value: string) => void;
  readonly onIncrement: (value: string) => void;
  readonly onSave: () => void;
}): JSX.Element {
  return (
    <StackVertical gap="md">
      <TextInput
        label={<Trans>Minutes per side</Trans>}
        type="number"
        value={props.minutes}
        onChangeText={props.onMinutes}
        onChange={props.onSave}
        dataSet={{ testid: 'game-session-minutes' }}
      />
      <TextInput
        label={<Trans>Seconds added after a move</Trans>}
        type="number"
        value={props.increment}
        onChangeText={props.onIncrement}
        onChange={props.onSave}
        dataSet={{ testid: 'game-session-increment' }}
      />
      <P variant="caption" tone="secondary">
        <Trans>Each time is saved as you leave its field.</Trans>
      </P>
    </StackVertical>
  );
}

type FrameClock = NonNullable<FrameOptions['clock']>;

function ClockSubtitle(props: { readonly clock: FrameClock }): JSX.Element {
  return (
    <Show
      when={props.clock.minutes > 0}
      fallback={<Trans>This game is untimed.</Trans>}
    >
      <Trans>
        Each side has {props.clock.minutes} minutes, plus{' '}
        {props.clock.increment} seconds a move.
      </Trans>
    </Show>
  );
}

function ClockModeSection(props: {
  readonly clock: FrameClock;
  readonly choices: FrameChoices;
  readonly minutes: string;
  readonly increment: string;
  readonly onChoose: Props['onChoose'];
}): JSX.Element {
  return (
    <MenuSection title={<Trans>Clock</Trans>}>
      <FrameChoiceRow
        choices={props.choices}
        id="game-session-untimed"
        title={<Trans>Play untimed</Trans>}
        caption={<Trans>No clock for either side</Trans>}
        selected={props.clock.minutes === 0}
        operation={() => props.onChoose({ operation: 'untimed' })}
      />
      <FrameChoiceRow
        choices={props.choices}
        id="game-session-timed"
        title={<Trans>Timed</Trans>}
        caption={
          <Trans>
            {props.minutes} minutes a side, plus {props.increment} seconds a
            move
          </Trans>
        }
        selected={props.clock.minutes > 0}
        operation={() =>
          props.onChoose({
            operation: 'clock',
            minutes: Number(props.minutes),
            increment: Number(props.increment),
          })
        }
      />
    </MenuSection>
  );
}

function SidesSection(props: {
  readonly choices: FrameChoices;
  readonly onChoose: Props['onChoose'];
}): JSX.Element {
  return (
    <MenuSection title={<Trans>Sides</Trans>}>
      <FrameChoiceRow
        choices={props.choices}
        id="game-session-swap"
        title={<Trans>Swap sides</Trans>}
        caption={<Trans>Everyone moves to the next side</Trans>}
        operation={() => props.onChoose({ operation: 'swap' })}
      />
    </MenuSection>
  );
}

/**
 * The clock, which the platform owns for every game played by turns: set
 * minutes and added seconds (saved as they are left), or play untimed.
 * Swapping who plays which side is agreed here too.
 */
function FrameClockSection(props: {
  readonly clock: FrameClock;
  readonly onChoose: Props['onChoose'];
}): JSX.Element {
  const [minutes, setMinutes] = createSignal(
    untrack(() => String(props.clock.minutes || 5))
  );
  const [increment, setIncrement] = createSignal(
    untrack(() => String(props.clock.increment))
  );
  const choices = createFrameChoices();
  const edited = (): boolean =>
    props.clock.minutes > 0 &&
    Number(minutes()) > 0 &&
    (Number(minutes()) !== props.clock.minutes ||
      Number(increment()) !== props.clock.increment);
  const save = (): void => {
    if (!edited()) return;
    void props.onChoose({
      operation: 'clock',
      minutes: Number(minutes()),
      increment: Number(increment()),
    });
  };
  return (
    <StackVertical gap="md" testId="game-session-setup-clock">
      <ClockModeSection
        clock={props.clock}
        choices={choices}
        minutes={minutes()}
        increment={increment()}
        onChoose={props.onChoose}
      />
      <ClockTimeFields
        minutes={minutes()}
        increment={increment()}
        onMinutes={setMinutes}
        onIncrement={setIncrement}
        onSave={save}
      />
      <SidesSection choices={choices} onChoose={props.onChoose} />
    </StackVertical>
  );
}

function hasRules(options: FrameOptions | null): options is FrameOptions {
  return (
    options !== null && (options.groups.length > 0 || options.players !== null)
  );
}

/** The clock and the game's options, inline on Setup. */
export function FrameAgreedSections(props: {
  readonly options: FrameOptions | null;
  readonly onChoose: Props['onChoose'];
}): JSX.Element {
  return (
    <>
      <Show when={props.options?.clock}>
        {(clock) => (
          <FrameClockSection clock={clock()} onChoose={props.onChoose} />
        )}
      </Show>
      <Show when={hasRules(props.options) ? props.options : null}>
        {(options) => (
          <FrameOptionsSection options={options()} onChoose={props.onChoose} />
        )}
      </Show>
    </>
  );
}

function PrivateSetupStatus(props: {
  readonly complete: boolean;
}): JSX.Element {
  return (
    <P
      variant="bodyBold"
      role="status"
      dataSet={{ testid: 'game-session-setup-status' }}
    >
      <Show
        when={props.complete}
        fallback={<Trans>Your private setup is incomplete.</Trans>}
      >
        <Trans>Your private setup is complete.</Trans>
      </Show>
    </P>
  );
}

function PrivateSetupHint(props: {
  readonly complete: boolean;
  readonly ready: boolean;
}): JSX.Element {
  return (
    <Text variant="inherit" testId="game-session-setup-hint">
      <Switch
        fallback={<Trans>Place every piece, or take a random setup.</Trans>}
      >
        <Match when={props.ready}>
          <Trans>It is locked while you are ready.</Trans>
        </Match>
        <Match when={props.complete}>
          <Trans>You can still move pieces until you are ready.</Trans>
        </Match>
      </Switch>
    </Text>
  );
}

function PrivateSetupReady(
  props: Pick<Props, 'onChoose' | 'onReady'> & {
    readonly onClose: () => void;
    readonly ready: boolean;
  }
): JSX.Element {
  return (
    <GameActionButton
      title={
        <Show when={props.ready} fallback={<Trans>I'm ready</Trans>}>
          <Trans>I'm not ready</Trans>
        </Show>
      }
      variant={props.ready ? 'outline' : 'solid'}
      size="lg"
      dataSet={{ testid: 'game-session-ready' }}
      operation={async () => {
        if (props.ready) {
          await props.onChoose({ operation: 'unready' });
          return;
        }
        await props.onReady();
        props.onClose();
      }}
    />
  );
}

/**
 * The person's own private setup, in a sheet over Setup: what getting
 * ready still needs, the game's own setup board, and under it whether it
 * is complete, getting ready with it and a random setup. Readiness that
 * cannot be given yet (an incomplete setup) is not offered. It locks while
 * they are ready or offline. Closing it returns to Setup.
 */
export function FramePrivateSetupSheet(
  props: Props & {
    readonly own: { readonly complete: boolean; readonly locked: boolean };
    readonly open: boolean;
    readonly onClose: () => void;
  }
): JSX.Element {
  const ready = (): boolean => props.setup?.start.readiness?.ready === true;
  const offered = (): boolean =>
    ready() || props.setup?.start.readiness?.blocked === false;
  return (
    <ResponsiveSurface
      visible={props.open}
      onClose={props.onClose}
      title={<Trans>Your private setup</Trans>}
      size="large"
      height="full"
      dataSet={{ testid: 'game-session-private-setup' }}
    >
      <StackVertical gap="md">
        <P variant="caption" tone="secondary">
          <Trans>Only you see it.</Trans>{' '}
          <PrivateSetupHint complete={props.own.complete} ready={ready()} />
        </P>
        {props.setupBoard}
        <GameLobbyDock
          status={<PrivateSetupStatus complete={props.own.complete} />}
          statusLines={1}
        >
          <Show when={offered()}>
            <PrivateSetupReady {...props} ready={ready()} />
          </Show>
          <GameActions sizing="fill">
            <GameActionButton
              title={<Trans>Random setup</Trans>}
              size="lg"
              dataSet={{ testid: 'game-session-setup-random' }}
              disabled={props.own.locked}
              operation={() => props.onRandomSetup()}
            />
            <Button
              title={<Trans>Done</Trans>}
              variant="outline"
              intent="neutral"
              size="lg"
              onClick={() => props.onClose()}
              dataSet={{ testid: 'game-session-setup-done' }}
            />
          </GameActions>
        </GameLobbyDock>
      </StackVertical>
    </ResponsiveSurface>
  );
}
