import { SvgFinish } from '@pkgs/ui-root-client-ts/create-icon';
import type { JSX } from '@solidjs/web';
import { createUniqueId, Match, Switch } from 'solid-js';
import { CruiserArt, DestroyerArt, SubmarineArt } from './escort-hulls';
import {
  type BattleshipShipClass,
  HULL_COLORS,
  paintFor,
  SHIP_LENGTHS,
  ShipHullShadow,
  type ShipPaint,
  Turret,
  type WarshipState,
} from './hull-parts';

export type { BattleshipShipClass, WarshipState };
export { SHIP_LENGTHS };

const CARRIER_HULL =
  'M22 26 L84 18 L452 14 L484 30 L488 50 L484 70 L452 86 L154 86 L92 91 L22 79 Z';

function CarrierDeckDetails(props: { readonly paint: ShipPaint }): JSX.Element {
  return (
    <>
      <line
        x1="54"
        y1="62"
        x2="444"
        y2="34"
        stroke={props.paint.mark}
        stroke-opacity="0.72"
        stroke-width="2.6"
        stroke-dasharray="16 12"
        stroke-linecap="round"
      />
      <line
        x1="60"
        y1="44"
        x2="180"
        y2="41"
        stroke={props.paint.mark}
        stroke-opacity="0.45"
        stroke-width="1.8"
      />
      <line
        x1="364"
        y1="26"
        x2="364"
        y2="74"
        stroke={props.paint.mark}
        stroke-opacity="0.32"
        stroke-width="2"
      />
      <path
        d="M110 35 L124 31 L118 35 L124 39 Z"
        fill={props.paint.mark}
        fill-opacity="0.82"
      />
      <path
        d="M150 34 L164 30 L158 34 L164 38 Z"
        fill={props.paint.mark}
        fill-opacity="0.82"
      />
    </>
  );
}

function CarrierIsland(props: { readonly paint: ShipPaint }): JSX.Element {
  return (
    <g>
      <rect
        x="284"
        y="61"
        width="76"
        height="21"
        rx="4"
        fill={props.paint.hull}
        stroke={props.paint.detail}
        stroke-width="2.4"
      />
      <rect
        x="296"
        y="66"
        width="22"
        height="11"
        rx="2"
        fill={props.paint.detail}
        fill-opacity="0.55"
      />
      <circle
        cx="338"
        cy="71.5"
        r="5"
        fill={props.paint.mark}
        fill-opacity="0.75"
      />
      <line
        x1="338"
        y1="62"
        x2="338"
        y2="81"
        stroke={props.paint.detail}
        stroke-width="2"
      />
    </g>
  );
}

function CarrierArt(props: {
  readonly paint: ShipPaint;
  readonly state: WarshipState;
}): JSX.Element {
  return (
    <g opacity={props.paint.opacity}>
      <path
        d="M468 20 Q494 34 496 50 Q494 66 468 80"
        fill="none"
        stroke={props.paint.wake}
        stroke-opacity="0.3"
        stroke-width="3"
        stroke-linecap="round"
      />
      <ShipHullShadow d={CARRIER_HULL} state={props.state} />
      <path
        d={CARRIER_HULL}
        fill={props.paint.hull}
        stroke={props.paint.stroke}
        stroke-width="2.4"
        stroke-dasharray={props.paint.dash}
        stroke-linejoin="round"
      />
      <path
        d="M36 30 L446 21 L472 34 L472 66 L446 79 L156 79 L98 83 L36 73 Z"
        fill={props.paint.deck}
        fill-opacity="0.62"
      />
      <CarrierDeckDetails paint={props.paint} />
      <CarrierIsland paint={props.paint} />
    </g>
  );
}

const BATTLESHIP_HULL =
  'M18 33 Q64 13 136 15 L336 18 Q380 31 390 50 Q380 69 336 82 L136 85 Q64 87 18 67 Q10 50 18 33 Z';

function BattleshipCitadel(props: { readonly paint: ShipPaint }): JSX.Element {
  return (
    <g>
      <rect
        x="184"
        y="32"
        width="82"
        height="36"
        rx="8"
        fill={props.paint.hull}
        stroke={props.paint.detail}
        stroke-width="2.2"
      />
      <rect
        x="200"
        y="38"
        width="32"
        height="24"
        rx="4"
        fill={props.paint.detail}
        fill-opacity="0.52"
      />
      <circle
        cx="246"
        cy="50"
        r="8"
        fill={props.paint.detail}
        fill-opacity="0.65"
      />
      <line
        x1="216"
        y1="26"
        x2="216"
        y2="74"
        stroke={props.paint.mark}
        stroke-opacity="0.7"
        stroke-width="2.2"
      />
      <Turret cx={96} barrels={3} facing={-1} paint={props.paint} />
      <Turret cx={148} barrels={3} facing={-1} paint={props.paint} />
      <Turret cx={304} barrels={3} facing={1} paint={props.paint} />
      <circle
        cx="350"
        cy="50"
        r="11"
        fill="none"
        stroke={props.paint.mark}
        stroke-opacity="0.55"
        stroke-width="2"
      />
    </g>
  );
}

function BattleshipArt(props: {
  readonly paint: ShipPaint;
  readonly state: WarshipState;
}): JSX.Element {
  return (
    <g opacity={props.paint.opacity}>
      <path
        d="M366 24 Q392 36 396 50 Q392 64 366 76"
        fill="none"
        stroke={props.paint.wake}
        stroke-opacity="0.32"
        stroke-width="3"
        stroke-linecap="round"
      />
      <ShipHullShadow d={BATTLESHIP_HULL} state={props.state} />
      <path
        d={BATTLESHIP_HULL}
        fill={props.paint.hull}
        stroke={props.paint.stroke}
        stroke-width="2.4"
        stroke-dasharray={props.paint.dash}
        stroke-linejoin="round"
      />
      <path
        d="M34 37 Q74 22 138 23 L330 26 Q364 36 372 50 Q364 64 330 74 L138 77 Q74 78 34 63 Z"
        fill={props.paint.deck}
        fill-opacity="0.56"
      />
      <BattleshipCitadel paint={props.paint} />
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
  const gradId = createUniqueId();
  const length = () => SHIP_LENGTHS[props.ship];
  const width = () => (props.orientation === 'h' ? length() * 100 : 100);
  const height = () => (props.orientation === 'h' ? 100 : length() * 100);
  const paint = () => paintFor(props.state, gradId);
  const hullBase = () =>
    props.state === 'sunk' ? HULL_COLORS.surface : HULL_COLORS.steel;
  const hullLit = () =>
    props.state === 'sunk' ? HULL_COLORS.hit : HULL_COLORS.highlight;
  return (
    <svg
      class={props.class}
      viewBox={`0 0 ${String(width())} ${String(height())}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <SvgFinish
          id={gradId}
          tone={hullBase()}
          shape={{ kind: 'linear', x2: '0', y2: '1' }}
          stops={[
            { at: 0, role: 'lit', color: hullLit() },
            { at: 0.45, role: 'tone' },
            { at: 1, role: 'shade', color: HULL_COLORS.sea },
          ]}
        />
      </defs>
      <g
        transform={
          props.orientation === 'v' ? 'translate(100 0) rotate(90)' : undefined
        }
      >
        <Switch>
          <Match when={props.ship === 'carrier'}>
            <CarrierArt paint={paint()} state={props.state} />
          </Match>
          <Match when={props.ship === 'battleship'}>
            <BattleshipArt paint={paint()} state={props.state} />
          </Match>
          <Match when={props.ship === 'cruiser'}>
            <CruiserArt paint={paint()} state={props.state} />
          </Match>
          <Match when={props.ship === 'submarine'}>
            <SubmarineArt paint={paint()} state={props.state} />
          </Match>
          <Match when={props.ship === 'destroyer'}>
            <DestroyerArt paint={paint()} state={props.state} />
          </Match>
        </Switch>
      </g>
    </svg>
  );
}
