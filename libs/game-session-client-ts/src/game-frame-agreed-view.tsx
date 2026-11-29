import { t } from '@lingui/core/macro';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { GameActionButton } from '@pkgs/ui-root-client-ts/game-action-button';
import { GameLobbyDock } from '@pkgs/ui-root-client-ts/game-lobby';
import { GameOptionField } from '@pkgs/ui-root-client-ts/game-option-field';
import { GameActions } from '@pkgs/ui-root-client-ts/game-section';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { ScreenIntro } from '@pkgs/ui-root-client-ts/screen-intro';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { TextInput } from '@pkgs/ui-root-client-ts/text-input';
import type { JSX } from '@solidjs/web';
import { createSignal, Match, Show, Switch, untrack } from 'solid-js';
import { createFrameChoices, FrameChoiceRow } from './game-frame-choice';
import { GameFrameOptions } from './game-frame-options';
import { FrameLobbyPage, FramePlacePage } from './game-frame-shell';
import type { FrameOptions } from './game-frame-view-types';
import type { FramePlaceProps } from './game-session-screen-view';

type Props = FramePlaceProps;

/**
 * The game's own options: its player count (shown, not changed: each count
 * is its own game) and the options its frame declares. The host changes
 * them, each change sent as it is made; everyone else reads them.
 */
export function FrameOptionsPlace(
  props: Props & { readonly options: FrameOptions }
): JSX.Element {
  return (
    <FramePlacePage
      {...props}
      screenId="game-session-setup-options"
      back={<Trans>Back to setup</Trans>}
      title={<Trans>Options</Trans>}
      subtitle={
        <Show
          when={props.options.editable}
          fallback={<Trans>The host chooses these.</Trans>}
        >
          <Trans>Each change is saved as you make it.</Trans>
        </Show>
      }
    >
      <StackVertical gap="md">
        {/* The count is read here, its note right under it; the seats in
            setup change it. */}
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
    </FramePlacePage>
  );
}

/**
 * A time for each side, saved as each field is left (a time is set by its
 * two fields together, so not at every keystroke).
 */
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

/**
 * The clock, which the platform owns for every game played by turns: set
 * minutes and added seconds (saved as they are left), or play untimed. Swapping who
 * plays which side is agreed here too. Each returns to the lobby.
 */
export function FrameClockPlace(
  props: Props & { readonly clock: NonNullable<FrameOptions['clock']> }
): JSX.Element {
  // Prefilled once with the clock as the place opens: a time being typed is
  // the person's until it is saved.
  const [minutes, setMinutes] = createSignal(
    untrack(() => String(props.clock.minutes || 5))
  );
  const [increment, setIncrement] = createSignal(
    untrack(() => String(props.clock.increment))
  );
  const choices = createFrameChoices(() => props.onClose());
  // A time is saved as its field is left, and on the way back too, so
  // leaving never drops an edit.
  const edited = (): boolean =>
    props.clock.minutes > 0 &&
    Number(minutes()) > 0 &&
    (Number(minutes()) !== props.clock.minutes ||
      Number(increment()) !== props.clock.increment);
  const save = (): Promise<void> =>
    edited()
      ? props.onChoose({
          operation: 'clock',
          minutes: Number(minutes()),
          increment: Number(increment()),
        })
      : Promise.resolve();
  return (
    <FramePlacePage
      {...props}
      onClose={() => void save().then(() => props.onClose())}
      screenId="game-session-setup-clock"
      back={<Trans>Back to setup</Trans>}
      title={<Trans>Clock and sides</Trans>}
      subtitle={
        <Show
          when={props.clock.minutes > 0}
          fallback={<Trans>This game is untimed.</Trans>}
        >
          <Trans>
            Each side has {props.clock.minutes} minutes, plus{' '}
            {props.clock.increment} seconds a move.
          </Trans>
        </Show>
      }
    >
      {/* The clock first: none, or the same time for each side; then the
          sides, apart, since changing them is not a clock setting. */}
      <MenuSection title={<Trans>Clock</Trans>}>
        <FrameChoiceRow
          choices={choices}
          id="game-session-untimed"
          title={<Trans>Play untimed</Trans>}
          caption={<Trans>No clock for either side</Trans>}
          selected={props.clock.minutes === 0}
          operation={() => props.onChoose({ operation: 'untimed' })}
        />
        <FrameChoiceRow
          choices={choices}
          id="game-session-timed"
          title={<Trans>Timed</Trans>}
          caption={
            <Trans>
              {minutes()} minutes a side, plus {increment()} seconds a move
            </Trans>
          }
          selected={props.clock.minutes > 0}
          operation={() =>
            props.onChoose({
              operation: 'clock',
              minutes: Number(minutes()),
              increment: Number(increment()),
            })
          }
        />
      </MenuSection>
      <ClockTimeFields
        minutes={minutes()}
        increment={increment()}
        onMinutes={setMinutes}
        onIncrement={setIncrement}
        onSave={() => void save()}
      />
      <MenuSection title={<Trans>Sides</Trans>}>
        <FrameChoiceRow
          choices={choices}
          id="game-session-swap"
          title={<Trans>Swap sides</Trans>}
          caption={<Trans>Everyone moves to the next side</Trans>}
          operation={() => props.onChoose({ operation: 'swap' })}
        />
      </MenuSection>
    </FramePlacePage>
  );
}

/** Where the setup stands, in the dock's one line. */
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

/** What getting ready still needs, read above the board. */
function PrivateSetupHint(props: {
  readonly complete: boolean;
  readonly ready: boolean;
}): JSX.Element {
  return (
    <P variant="caption" tone="secondary" testId="game-session-setup-hint">
      <Switch
        fallback={
          <Trans>
            Place every piece on the board, or take a random setup. Then you can
            get ready.
          </Trans>
        }
      >
        <Match when={props.ready}>
          <Trans>It is locked while you are ready.</Trans>
        </Match>
        <Match when={props.complete}>
          <Trans>You can still move pieces until you are ready.</Trans>
        </Match>
      </Switch>
    </P>
  );
}

/** Getting ready with the setup, or taking that readiness back. */
function PrivateSetupReady(
  props: Pick<Props, 'onChoose' | 'onReady' | 'onClose'> & {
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
 * The person's own private setup: what getting ready still needs, the
 * game's own setup board, and under it, in a dock that never scrolls,
 * whether it is complete, getting ready with it and a random setup. The
 * dock is as short as it can be, so a phone keeps the board: readiness
 * that cannot be given yet (an incomplete setup) is not offered. It locks
 * while they are ready or offline.
 */
export function FramePrivateSetupPlace(
  props: Props & {
    readonly own: { readonly complete: boolean; readonly locked: boolean };
  }
): JSX.Element {
  const ready = (): boolean => props.setup?.start.readiness?.ready === true;
  // Readiness is offered when it can be given now, or taken back.
  const offered = (): boolean =>
    ready() || props.setup?.start.readiness?.blocked === false;
  return (
    <FrameLobbyPage
      {...props}
      screenId="game-session-private-setup"
      dock={
        <GameLobbyDock
          status={<PrivateSetupStatus complete={props.own.complete} />}
        >
          <Show when={offered()}>
            <PrivateSetupReady {...props} ready={ready()} />
          </Show>
          {/* The way back sits in the dock beside the random setup, so the
              footer never hides it. */}
          <GameActions sizing="fill">
            <GameActionButton
              title={<Trans>Random setup</Trans>}
              size="lg"
              dataSet={{ testid: 'game-session-setup-random' }}
              disabled={props.own.locked}
              operation={() => props.onRandomSetup()}
            />
            <Button
              title={<Trans>Back to setup</Trans>}
              variant="outline"
              intent="neutral"
              size="lg"
              onClick={() => props.onClose()}
              dataSet={{ testid: 'game-session-place-back' }}
            />
          </GameActions>
        </GameLobbyDock>
      }
    >
      <StackVertical gap="sm">
        <ScreenIntro
          title={<Trans>Your private setup</Trans>}
          subtitle={<Trans>Only you see it.</Trans>}
        />
        <PrivateSetupHint complete={props.own.complete} ready={ready()} />
      </StackVertical>
      {props.setupBoard}
    </FrameLobbyPage>
  );
}
