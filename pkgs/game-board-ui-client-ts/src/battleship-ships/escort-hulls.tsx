import type { JSX } from '@solidjs/web';
import {
  ShipHullShadow,
  type ShipPaint,
  Turret,
  type WarshipState,
} from './hull-parts';

const CRUISER_HULL =
  'M14 38 Q56 17 114 19 L254 22 Q284 35 290 50 Q284 65 254 78 L114 81 Q56 83 14 62 Q8 50 14 38 Z';

function CruiserDeck(props: { readonly paint: ShipPaint }): JSX.Element {
  return (
    <g>
      <rect
        x="96"
        y="37"
        width="32"
        height="26"
        rx="3"
        fill={props.paint.detail}
        fill-opacity="0.48"
        stroke={props.paint.mark}
        stroke-opacity="0.45"
        stroke-width="1.6"
      />
      <path
        d="M142 32 L202 35 L216 50 L202 65 L142 68 Z"
        fill={props.paint.hull}
        stroke={props.paint.detail}
        stroke-width="2.2"
      />
      <circle
        cx="172"
        cy="50"
        r="6.5"
        fill={props.paint.mark}
        fill-opacity="0.72"
      />
      <Turret cx={66} barrels={2} facing={-1} paint={props.paint} />
      <circle
        cx="244"
        cy="50"
        r="12"
        fill="none"
        stroke={props.paint.mark}
        stroke-opacity="0.6"
        stroke-width="2"
      />
    </g>
  );
}

/** Render the top-down SVG hull and deck art for a three-cell cruiser. */
export function CruiserArt(props: {
  readonly paint: ShipPaint;
  readonly state: WarshipState;
}): JSX.Element {
  return (
    <g opacity={props.paint.opacity}>
      <path
        d="M270 28 Q292 38 295 50 Q292 62 270 72"
        fill="none"
        stroke={props.paint.wake}
        stroke-opacity="0.3"
        stroke-width="2.8"
        stroke-linecap="round"
      />
      <ShipHullShadow d={CRUISER_HULL} state={props.state} />
      <path
        d={CRUISER_HULL}
        fill={props.paint.hull}
        stroke={props.paint.stroke}
        stroke-width="2.4"
        stroke-dasharray={props.paint.dash}
        stroke-linejoin="round"
      />
      <path
        d="M28 41 Q64 26 116 27 L248 29 Q270 39 274 50 Q270 61 248 71 L116 73 Q64 74 28 59 Z"
        fill={props.paint.deck}
        fill-opacity="0.54"
      />
      <CruiserDeck paint={props.paint} />
    </g>
  );
}

const SUBMARINE_HULL =
  'M24 50 C24 23 68 21 128 21 L234 25 C268 29 286 40 288 50 C286 60 268 71 234 75 L128 79 C68 79 24 77 24 50 Z';

function SubmarineSail(props: { readonly paint: ShipPaint }): JSX.Element {
  return (
    <g>
      <line
        x1="50"
        y1="50"
        x2="258"
        y2="50"
        stroke={props.paint.detail}
        stroke-opacity="0.52"
        stroke-width="3"
        stroke-linecap="round"
      />
      <path
        d="M52 33 Q34 50 52 67"
        fill="none"
        stroke={props.paint.mark}
        stroke-opacity="0.5"
        stroke-width="2"
      />
      <rect
        x="108"
        y="36"
        width="64"
        height="28"
        rx="14"
        fill={props.paint.deck}
        stroke={props.paint.stroke}
        stroke-width="2.2"
      />
      <circle
        cx="132"
        cy="50"
        r="4.5"
        fill={props.paint.mark}
        fill-opacity="0.82"
      />
      <circle
        cx="150"
        cy="50"
        r="3"
        fill={props.paint.mark}
        fill-opacity="0.55"
      />
    </g>
  );
}

/** Render the top-down SVG hull and sail art for a three-cell submarine. */
export function SubmarineArt(props: {
  readonly paint: ShipPaint;
  readonly state: WarshipState;
}): JSX.Element {
  return (
    <g opacity={props.paint.opacity}>
      <ShipHullShadow d={SUBMARINE_HULL} state={props.state} />
      <rect
        x="128"
        y="10"
        width="14"
        height="80"
        rx="5"
        fill={props.paint.hull}
        stroke={props.paint.stroke}
        stroke-width="2"
      />
      <rect
        x="252"
        y="20"
        width="12"
        height="60"
        rx="4"
        fill={props.paint.hull}
        stroke={props.paint.stroke}
        stroke-width="2"
      />
      <path
        d={SUBMARINE_HULL}
        fill={props.paint.hull}
        stroke={props.paint.stroke}
        stroke-width="2.4"
        stroke-dasharray={props.paint.dash}
        stroke-linejoin="round"
      />
      <SubmarineSail paint={props.paint} />
    </g>
  );
}

const DESTROYER_HULL =
  'M12 42 Q42 19 84 21 L170 25 Q189 37 192 50 Q189 63 170 75 L84 79 Q42 81 12 58 Z';

/** Render the top-down SVG hull and deck art for a two-cell destroyer. */
export function DestroyerArt(props: {
  readonly paint: ShipPaint;
  readonly state: WarshipState;
}): JSX.Element {
  return (
    <g opacity={props.paint.opacity}>
      <ShipHullShadow d={DESTROYER_HULL} state={props.state} />
      <path
        d={DESTROYER_HULL}
        fill={props.paint.hull}
        stroke={props.paint.stroke}
        stroke-width="2.4"
        stroke-dasharray={props.paint.dash}
        stroke-linejoin="round"
      />
      <path
        d="M26 44 Q50 28 86 29 L164 32 Q178 41 180 50 Q178 59 164 68 L86 71 Q50 72 26 56 Z"
        fill={props.paint.deck}
        fill-opacity="0.52"
      />
      <rect
        x="86"
        y="33"
        width="54"
        height="34"
        rx="6"
        fill={props.paint.hull}
        stroke={props.paint.detail}
        stroke-width="2.2"
      />
      <rect
        x="96"
        y="39"
        width="18"
        height="22"
        rx="3"
        fill={props.paint.detail}
        fill-opacity="0.55"
      />
      <circle
        cx="126"
        cy="50"
        r="5"
        fill={props.paint.mark}
        fill-opacity="0.78"
      />
      <Turret cx={54} barrels={1} facing={-1} paint={props.paint} />
    </g>
  );
}
