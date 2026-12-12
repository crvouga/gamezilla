import {
  type ClockSpeed,
  MULTIPLAYER_SPEEDS,
  TIME_CONTROLS,
  timeControlKey,
} from '@libs/game-matchmaking-shared-ts/time-control';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { Grid } from '@pkgs/ui-root-client-ts/grid';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';
import { SpeedIcon, SpeedName } from './speed-name';
import { timeControlChoiceText, timeControlWords } from './time-control-name';

function SpeedSection(props: {
  readonly speed: ClockSpeed;
  readonly timeControl: string;
  readonly onChoose: (timeControl: string) => void;
}): JSX.Element {
  return (
    <MenuSection
      title={
        <StackHorizontal align="center" gap="xs">
          <SpeedIcon speed={props.speed} />
          <SpeedName speed={props.speed} />
        </StackHorizontal>
      }
      footer={
        props.speed === 'daily' ? <Trans>Max time per move</Trans> : undefined
      }
    >
      <Grid columns={3} gap="sm">
        <For each={TIME_CONTROLS.filter((c) => c.speed === props.speed)}>
          {(control) => (
            <Button
              title={timeControlChoiceText(control.id)}
              aria-label={timeControlWords(control.id)}
              aria-pressed={props.timeControl === control.id}
              variant={props.timeControl === control.id ? 'solid' : 'outline'}
              intent={props.timeControl === control.id ? 'primary' : 'neutral'}
              onClick={() => props.onChoose(control.id)}
              dataSet={{
                testid: `multiplayer-time-control-${timeControlKey(control.id)}`,
              }}
            />
          )}
        </For>
      </Grid>
    </MenuSection>
  );
}

/**
 * The clock a search is for, inline on the setup: every offered time
 * control, grouped by its speed, the chosen one marked.
 */
export function MultiplayerTimeControlView(props: {
  readonly timeControl: string;
  readonly onChoose: (timeControl: string) => void;
}): JSX.Element {
  return (
    <For each={MULTIPLAYER_SPEEDS}>
      {(speed) => (
        <SpeedSection
          speed={speed}
          timeControl={props.timeControl}
          onChoose={props.onChoose}
        />
      )}
    </For>
  );
}
