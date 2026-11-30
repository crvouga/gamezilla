import type { JSX } from '@solidjs/web';
import { createUniqueId } from 'solid-js';

export function CourtArtwork(): JSX.Element {
  const id = createUniqueId();
  return (
    <>
      <CourtPaints id={id} />
      <rect width="40" height="40" rx="9" fill={`url(#${id}-shell)`} />
      <rect
        x="3"
        y="4"
        width="34"
        height="33"
        rx="6"
        fill="var(--ui-color-game-pong-canvas)"
      />
      <rect
        x="4"
        y="5"
        width="32"
        height="30"
        rx="5"
        fill={`url(#${id}-bed)`}
      />
      <path
        d="M7 12V9H33V12 M7 28V32H33V28 M20 8V32"
        fill="none"
        stroke="var(--ui-color-game-pong-muted)"
        stroke-width="0.6"
        stroke-dasharray="2 2"
      />
      <circle
        cx="20"
        cy="20"
        r="5"
        fill="none"
        stroke="var(--ui-color-game-pong-muted)"
        stroke-width="0.6"
      />
      <g fill="var(--ui-color-game-pong-canvas)">
        <rect x="7" y="12" width="5" height="13" rx="2" />
        <rect x="29" y="19" width="5" height="13" rx="2" />
        <ellipse cx="25" cy="18" rx="4" ry="3" />
      </g>
      <rect
        x="6"
        y="10"
        width="5"
        height="13"
        rx="2"
        fill="var(--ui-color-player1)"
      />
      <rect
        x="28"
        y="17"
        width="5"
        height="13"
        rx="2"
        fill="var(--ui-color-player2)"
      />
      <rect
        x="6"
        y="10"
        width="5"
        height="13"
        rx="2"
        fill={`url(#${id}-shine)`}
      />
      <rect
        x="28"
        y="17"
        width="5"
        height="13"
        rx="2"
        fill={`url(#${id}-shine)`}
      />
      <circle cx="24" cy="16" r="3" fill="var(--ui-color-game-pong-ink)" />
      <circle cx="24" cy="16" r="3" fill={`url(#${id}-shine)`} />
      <path
        d="M7 2H32 Q38 2 38 9"
        fill="none"
        stroke="var(--ui-color-game-pong-ink)"
        stroke-opacity="0.4"
        stroke-width="0.5"
      />
    </>
  );
}

function CourtPaints(props: { readonly id: string }): JSX.Element {
  return (
    <defs>
      <linearGradient id={`${props.id}-shell`} x2="0.8" y2="1">
        <stop stop-color="var(--ui-color-game-pong-muted)" />
        <stop offset="0.18" stop-color="var(--ui-color-game-pong-surface)" />
        <stop offset="1" stop-color="var(--ui-color-game-pong-canvas)" />
      </linearGradient>
      <radialGradient id={`${props.id}-bed`} cx="0.2" cy="0.1" r="1">
        <stop stop-color="var(--ui-color-game-pong-surface)" />
        <stop offset="1" stop-color="var(--ui-color-game-pong-canvas)" />
      </radialGradient>
      <linearGradient id={`${props.id}-shine`} x2="1" y2="1">
        <stop stop-color="var(--ui-color-highlight)" stop-opacity="0.6" />
        <stop
          offset="0.48"
          stop-color="var(--ui-color-highlight)"
          stop-opacity="0"
        />
        <stop
          offset="1"
          stop-color="var(--ui-color-game-pong-canvas)"
          stop-opacity="0.65"
        />
      </linearGradient>
    </defs>
  );
}
