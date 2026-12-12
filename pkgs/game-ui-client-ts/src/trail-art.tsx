import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

export const TRAIL_DECK = 'var(--ui-color-game-light-cycles-canvas)';
export const TRAIL_RIM = 'var(--ui-color-game-light-cycles-surface)';
export const TRAIL_PAINTS = [
  'var(--ui-color-game-light-cycles-accent)',
  'var(--ui-color-game-light-cycles-one)',
  'var(--ui-color-game-light-cycles-two)',
  'var(--ui-color-game-light-cycles-ink)',
] as const;

type Paint = { index: 0 | 1 | 2 | 3 };

/** Solid, slash, porthole and inset square. Every occupied cell has a continuous base. */
export function TrailPattern(
  props: Paint & { id: string; scale?: number }
): JSX.Element {
  return (
    <pattern
      id={props.id}
      data-rider={props.index}
      width="1"
      height="1"
      patternUnits="userSpaceOnUse"
      patternTransform={props.scale ? `scale(${props.scale})` : undefined}
    >
      <rect width="1" height="1" fill={TRAIL_PAINTS[props.index]} />
      <g fill={TRAIL_DECK} opacity=".66">
        <Show when={props.index === 1}>
          <path d="M0 .8L.8 0H1V.2L.2 1H0ZM0 0H.2L0 .2ZM1 1H.8L1 .8Z" />
        </Show>
        <Show when={props.index === 2}>
          <circle cx=".5" cy=".5" r=".29" />
        </Show>
        <Show when={props.index === 3}>
          <path d="M.18 .18H.82V.82H.18Z M.4 .4V.6H.6V.4Z" />
        </Show>
      </g>
    </pattern>
  );
}

/** Twin skids and swept nose, in cell units facing up. Leave the cockpit clear for a seat letter. */
export function CycleHull(props: Paint): JSX.Element {
  return (
    <g
      fill={TRAIL_PAINTS[props.index]}
      stroke={TRAIL_DECK}
      stroke-linejoin="round"
    >
      <path
        stroke-width=".16"
        d="M0 -1.6L.86 -.85V-.44L1.09 -.19V1.06H.58L.36 .79H-.36L-.58 1.06H-1.09V-.19L-.86 -.44V-.85Z"
      />
      <path
        fill="none"
        stroke-width=".15"
        d="M-.46 -.77L0 -1.19L.46 -.77M-.73 .36V1M.73 .36V1"
      />
    </g>
  );
}
