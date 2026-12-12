import type { JSX } from '@solidjs/web';
import type { ShipPaint } from './hull-parts';

const hulls = {
  cruiser: {
    outline: 'M12 28 74 16H222Q261 19 290 50Q261 81 222 84H74L12 72Z',
    deck: 'M28 37 76 28H216Q247 28 269 50Q247 72 216 72H76L28 63Z',
    bridge: 'M100 36H180L198 50 180 64H100ZM222 40a10 10 0 1 0 .01 0',
    stripe: 'M53 32h11v36H53zM74 29h11v42H74z',
  },
  submarine: {
    outline:
      'M16 50 46 32V14H58V28Q94 19 144 19H222C310 19 310 81 222 81H144Q94 81 58 72V86H46V68Z',
    deck: 'M54 50Q90 31 150 31H221C285 31 285 69 221 69H150Q90 69 54 50Z',
    bridge: 'M142 39h38a11 11 0 0 1 0 22h-38a11 11 0 0 1 0-22',
    stripe: 'M212 31h11v38h-11z',
  },
  destroyer: {
    outline: 'M12 22H116L158 30 190 50 158 70 116 78H12Z',
    deck: 'M25 33H118L154 40 170 50 154 60 118 67H25Z',
    bridge: 'M82 39H120L132 50 120 61H82Z',
    stripe: 'M42 33h11v34H42z',
  },
};

export function EscortArt(props: {
  readonly paint: ShipPaint;
  readonly ship: keyof typeof hulls;
}): JSX.Element {
  const shape = () => hulls[props.ship];
  return (
    <g opacity={props.paint.opacity}>
      <path
        d={shape().outline}
        fill={props.paint.hull}
        stroke={props.paint.stroke}
        stroke-width="5"
        stroke-linejoin="round"
        stroke-dasharray={props.paint.dash}
      />
      <path d={shape().deck} fill={props.paint.deck} />
      <path d={shape().bridge} fill={props.paint.hull} />
      <path d={shape().stripe} fill={props.paint.mark} />
    </g>
  );
}
