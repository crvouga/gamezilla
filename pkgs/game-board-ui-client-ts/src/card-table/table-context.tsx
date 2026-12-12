import {
  useThemeLayout,
  useUiCue,
} from '@pkgs/ui-root-client-ts/theme-context';
import { ariaBoolean } from '@pkgs/ui-root-shared-ts/aria-boolean';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { children, Show } from 'solid-js';
import { GameDisclosure } from '../game-disclosure';
import type { CardTableAction, CardTableProps, CardTableSeat } from './index';

type HeartsControls = NonNullable<CardTableProps['hearts']>;

/** On a short, narrow phone the passing hand is the primary task. Keep
 * the full player table available through the existing disclosure, and
 * show it directly as soon as tricks begin or more space is available. */
export function CardTableContext(props: {
  passing: boolean;
  summary: string | undefined;
  testId: string;
  children: JSX.Element;
}): JSX.Element {
  const theme = useThemeLayout();
  const content = children(() => props.children);
  const compact = () =>
    props.passing &&
    props.summary !== undefined &&
    theme.layout().width <= 360 &&
    theme.layout().height <= 640;
  return (
    <Show when={compact()} fallback={content()}>
      <GameDisclosure
        title={props.summary}
        rule={false}
        dataSet={{ testid: `${props.testId}-table-toggle` }}
      >
        {content()}
      </GameDisclosure>
    </Show>
  );
}

export function SeatFocus(props: {
  controls: HeartsControls;
  seat: CardTableSeat;
}) {
  const cue = useUiCue();
  const label = () =>
    props.controls.input.view().scale > 1
      ? props.controls.fit + ' · ' + props.seat.name
      : props.controls.focus(props.seat.name);
  return (
    <SdkButton
      type="button"
      data-seat-focus=""
      aria-label={label()}
      title={label()}
      onClick={(e) => {
        cue('choose');
        props.controls.input.focus(e.currentTarget);
      }}
    />
  );
}

export function ConfirmSlot(props: { action: CardTableAction }) {
  return (
    <SdkButton
      type="button"
      data-confirm-slot=""
      aria-description={props.action.status}
      title={props.action.status}
      data-testid={props.action.testId}
      aria-label={props.action.label}
      disabled={!props.action.enabled}
      onClick={props.action.onActivate}
    >
      {props.action.enabled ? '✓' : null}
    </SdkButton>
  );
}

export function Pile(props: { hearts: HeartsControls }) {
  const cue = useUiCue();
  return (
    <Show when={props.hearts.pile}>
      {(pile) => (
        <SdkButton
          type="button"
          data-trick-pile=""
          aria-label={pile().label}
          title={pile().label}
          aria-expanded={ariaBoolean(pile().open)}
          onClick={() => {
            cue(pile().open ? 'cancel' : 'choose');
            props.hearts.input.reset();
            pile().toggle();
          }}
        >
          {pile().open ? '↩' : pile().count}
        </SdkButton>
      )}
    </Show>
  );
}

export function TrickStep(props: {
  complete: boolean;
  hearts: HeartsControls | undefined;
}) {
  const cue = useUiCue();
  return (
    <Show
      when={
        (props.hearts?.pile?.open === true ||
          (props.complete && !props.hearts?.confirm?.enabled)) &&
        props.hearts?.pile
      }
    >
      {(pile) => (
        <SdkButton
          type="button"
          data-trick-step=""
          aria-label={
            pile().open
              ? pile().stepLabel
              : pile().label + ' · ' + String(pile().count)
          }
          title={pile().open ? pile().stepLabel : pile().label}
          onClick={() => {
            cue('choose');
            if (pile().open) pile().step();
            else pile().toggle();
          }}
        />
      )}
    </Show>
  );
}
