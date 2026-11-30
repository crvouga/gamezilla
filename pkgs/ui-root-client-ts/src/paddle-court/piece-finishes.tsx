import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';

const COLORS = ['player1', 'player2', 'player3', 'player4'] as const;

export function PieceFinishes(props: { readonly id: string }): JSX.Element {
  return (
    <defs>
      <For each={COLORS}>
        {(color) => (
          <linearGradient id={`${props.id}-${color}`} x2="1" y2="0.25">
            <stop stop-color="var(--ui-color-game-pong-ink)" />
            <stop offset="0.2" stop-color={`var(--ui-color-${color})`} />
            <stop offset="0.65" stop-color={`var(--ui-color-${color})`} />
            <stop offset="1" stop-color="var(--ui-color-game-pong-canvas)" />
          </linearGradient>
        )}
      </For>
      <radialGradient id={`${props.id}-ball`} cx="0.3" cy="0.25" r="0.8">
        <stop stop-color="var(--ui-color-highlight)" />
        <stop offset="0.5" stop-color="var(--ui-color-game-pong-ink)" />
        <stop offset="1" stop-color="var(--ui-color-game-pong-muted)" />
      </radialGradient>
    </defs>
  );
}
