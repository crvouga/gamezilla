import type { AvatarSeatColor } from '@pkgs/ui-root-client-ts/avatar';
import type { JSX } from '@solidjs/web';

const courtRail =
  'M0 0H256L248 12H0ZM0 400H200L208 388H0ZM267 0H278L270 12H259ZM211 400H222L230 388H219Z';
const canvas = 'var(--ui-color-game-pong-canvas)';
const ink = 'var(--ui-color-game-pong-ink)';
const muted = 'var(--ui-color-game-pong-muted)';
const surface = 'var(--ui-color-game-pong-surface)';

function paddleTone(color: AvatarSeatColor | undefined): string {
  if (!color) return ink;
  return `var(--ui-color-${color})`;
}

/** Keep the rally and square crop on the same centre line. */
export function CourtLines(props: { miniature?: boolean }): JSX.Element {
  const short = () => props.miniature;
  return (
    <svg
      width="100%"
      height="100%"
      viewBox={short() ? '100 0 400 400' : '0 0 600 400'}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path fill={canvas} d="M0 0H600V400H0Z" />
      <path
        fill={surface}
        opacity=".42"
        d="M0 0H160L80 400H0ZM600 400H440L520 0H600Z"
      />
      <path
        stroke={muted}
        opacity=".48"
        stroke-width={short() ? 8 : 3}
        stroke-dasharray={short() ? '20 16' : '10 9'}
        d="M300 0V140M300 260V400"
      />
      <circle
        cx="300"
        cy="200"
        r="60"
        fill="none"
        stroke={surface}
        stroke-width={short() ? 9 : 3}
      />
      <path fill={surface} d="M268 200L292 182V218ZM332 200L308 182V218Z" />
      <g transform={short() ? 'translate(0 22) scale(1 .89)' : undefined}>
        <path fill={paddleTone('player1')} d={courtRail} />
        <path
          fill={paddleTone('player2')}
          transform="rotate(180 300 200)"
          d={courtRail}
        />
      </g>
    </svg>
  );
}

export function CourtPaddle(props: {
  x: number;
  y: number;
  width: number;
  height: number;
  color?: AvatarSeatColor | undefined;
  class?: string | undefined;
  side?: string | undefined;
  controlled?: boolean | undefined;
  testId?: string | undefined;
}): JSX.Element {
  return (
    <rect
      class={props.class}
      data-side={props.side}
      data-color={props.color}
      data-testid={props.testId}
      data-controlled={props.controlled?.toString()}
      x={props.x - props.width / 2}
      y={props.y - props.height / 2}
      width={props.width}
      height={props.height}
      rx={props.width / 2}
      fill={paddleTone(props.color)}
      stroke={ink}
      stroke-width="1"
    />
  );
}

export function CourtBall(props: {
  x: number;
  y: number;
  radius: number;
  size?: number | undefined;
  testId?: string | undefined;
}): JSX.Element {
  return (
    <circle
      data-testid={props.testId}
      data-ball-x={props.x}
      data-ball-y={props.y}
      data-ball-size={props.size}
      cx={props.x}
      cy={props.y}
      r={props.radius}
      fill={ink}
      stroke={canvas}
      stroke-width={props.radius / 3}
      paint-order="stroke fill"
    />
  );
}

export function CourtArtwork(): JSX.Element {
  return (
    <g data-game-surface="pong">
      <CourtLines miniature />
      <CourtPaddle x={7} y={15} width={5} height={17} color="player1" />
      <CourtPaddle x={33} y={25} width={5} height={17} color="player2" />
      <CourtBall x={24} y={13} radius={3.4} />
    </g>
  );
}
