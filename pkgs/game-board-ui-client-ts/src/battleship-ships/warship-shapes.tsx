import { Flagship } from '@pkgs/game-ui-client-ts/game-tile/board-art';
import type { JSX } from '@solidjs/web';
import { Match, Switch } from 'solid-js';
import { EscortArt } from './escort-hulls';
import {
  type BattleshipShipClass,
  paintFor,
  SHIP_LENGTHS,
  type ShipPaint,
  type WarshipState,
} from './hull-parts';

export type { BattleshipShipClass, WarshipState };
export { SHIP_LENGTHS };

function CarrierArt(props: { readonly paint: ShipPaint }): JSX.Element {
  return (
    <g opacity={props.paint.opacity}>
      <path
        d="M12 21L70 10H450L488 30V70L450 90H70L12 79Z"
        fill={props.paint.hull}
        stroke={props.paint.stroke}
        stroke-width="5"
        stroke-dasharray={props.paint.dash}
      />
      <path
        d="M26 30L76 21H446L470 34V66L446 79H76L26 70Z"
        fill={props.paint.deck}
      />
      <path
        d="M44 53L450 39"
        stroke={props.paint.mark}
        stroke-width="6"
        stroke-dasharray="26 12"
      />
      <path
        d="M56 32v41m10-41v41m364-44v42m10-42v42"
        stroke={props.paint.stroke}
        stroke-width="5"
      />
      <path
        d="M260 61H350L363 73 350 85H260Z"
        fill={props.paint.detail}
        stroke={props.paint.hull}
        stroke-width="4"
      />
      <path d="M275 73h30m9 0h20" stroke={props.paint.mark} stroke-width="8" />
    </g>
  );
}

/** Top-down naval warship artwork scaled cleanly to its grid cell span. */
export function WarshipArtwork(props: {
  readonly ship: BattleshipShipClass;
  readonly orientation: 'h' | 'v';
  readonly state: WarshipState;
  readonly class?: string | undefined;
}): JSX.Element {
  const length = () => SHIP_LENGTHS[props.ship];
  const width = () => (props.orientation === 'h' ? length() * 100 : 100);
  const height = () => (props.orientation === 'h' ? 100 : length() * 100);
  const paint = () => paintFor(props.state);
  return (
    <svg
      class={props.class}
      viewBox={`0 0 ${String(width())} ${String(height())}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <g
        transform={
          props.orientation === 'v' ? 'translate(100 0) rotate(90)' : undefined
        }
      >
        <Switch>
          <Match when={props.ship === 'carrier'}>
            <CarrierArt paint={paint()} />
          </Match>
          <Match when={props.ship === 'battleship'}>
            <Flagship paint={paint()} />
          </Match>
          <Match when={props.ship === 'cruiser'}>
            <EscortArt ship="cruiser" paint={paint()} />
          </Match>
          <Match when={props.ship === 'submarine'}>
            <EscortArt ship="submarine" paint={paint()} />
          </Match>
          <Match when={props.ship === 'destroyer'}>
            <EscortArt ship="destroyer" paint={paint()} />
          </Match>
        </Switch>
      </g>
    </svg>
  );
}
