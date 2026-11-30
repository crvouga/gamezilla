import type { JSX } from '@solidjs/web';

/** Shared smoked-cyan deck and machined rim for the arena and its icon. */
export function TrailMaterial(props: { id: string }): JSX.Element {
  return (
    <>
      <linearGradient id={`${props.id}-deck`} x2="85%" y2="100%">
        <stop stop-color="var(--ui-color-game-light-cycles-surface)" />
        <stop
          offset="0.48"
          stop-color="var(--ui-color-game-light-cycles-canvas)"
        />
        <stop
          offset="1"
          stop-color="var(--ui-color-game-light-cycles-canvas)"
        />
      </linearGradient>
      <linearGradient id={`${props.id}-rim`} x2="70%" y2="100%">
        <stop stop-color="var(--ui-color-game-light-cycles-muted)" />
        <stop
          offset="0.18"
          stop-color="var(--ui-color-game-light-cycles-surface)"
        />
        <stop
          offset="0.52"
          stop-color="var(--ui-color-game-light-cycles-canvas)"
        />
        <stop
          offset="1"
          stop-color="var(--ui-color-game-light-cycles-surface)"
        />
      </linearGradient>
      <linearGradient id={`${props.id}-bevel`} x2="0%" y2="100%">
        <stop
          stop-color="var(--ui-color-game-light-cycles-ink)"
          stop-opacity="0.48"
        />
        <stop
          offset="0.32"
          stop-color="var(--ui-color-game-light-cycles-ink)"
          stop-opacity="0"
        />
        <stop
          offset="0.7"
          stop-color="var(--ui-color-game-light-cycles-canvas)"
          stop-opacity="0"
        />
        <stop
          offset="1"
          stop-color="var(--ui-color-game-light-cycles-canvas)"
          stop-opacity="0.64"
        />
      </linearGradient>
    </>
  );
}
