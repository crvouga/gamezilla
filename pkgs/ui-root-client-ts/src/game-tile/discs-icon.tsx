import type { JSX } from '@solidjs/web';
import { createUniqueId, Show } from 'solid-js';

function IconPaints(props: { id: string }): JSX.Element {
  return (
    <defs>
      <linearGradient id={`${props.id}-rack`} x2="0.75" y2="1">
        <stop stop-color="var(--ui-color-game-connect-four-muted)" />
        <stop
          offset="0.35"
          stop-color="var(--ui-color-game-connect-four-surface)"
        />
        <stop
          offset="1"
          stop-color="var(--ui-color-game-connect-four-canvas)"
        />
      </linearGradient>
      <radialGradient id={`${props.id}-hole`} cx="0.65" cy="0.85">
        <stop stop-color="var(--ui-color-game-connect-four-surface)" />
        <stop
          offset="1"
          stop-color="var(--ui-color-game-connect-four-canvas)"
        />
      </radialGradient>
      <linearGradient id={`${props.id}-gloss`} x2="0.7" y2="1">
        <stop
          stop-color="var(--ui-color-game-connect-four-ink)"
          stop-opacity="0.6"
        />
        <stop
          offset="0.45"
          stop-color="var(--ui-color-game-connect-four-ink)"
          stop-opacity="0"
        />
        <stop
          offset="1"
          stop-color="var(--ui-color-game-connect-four-canvas)"
          stop-opacity="0.5"
        />
      </linearGradient>
    </defs>
  );
}

function IconSocket(props: {
  row: number;
  column: number;
  paint: (name: string) => string;
}): JSX.Element {
  const filled = () =>
    props.row >= 2 || (props.row === 1 && props.column === 2);
  const red = () => props.row === 3 || props.column === 2;
  return (
    <g
      transform={`translate(${6.5 + props.column * 9} ${6.5 + props.row * 9})`}
    >
      <circle cy="0.5" r="3.7" fill={props.paint('hole')} />
      <Show when={filled()}>
        <circle
          r="3.25"
          fill={
            red()
              ? 'var(--ui-color-game-connect-four-one)'
              : 'var(--ui-color-game-connect-four-two)'
          }
        />
        <circle r="3.25" fill={props.paint('gloss')} />
        <circle
          r="2.3"
          fill="none"
          stroke="var(--ui-color-game-connect-four-canvas)"
          stroke-opacity="0.35"
          stroke-width="0.5"
        />
        <Show
          when={red()}
          fallback={
            <path
              d="M0-1.2 1.2 0 0 1.2-1.2 0Z"
              fill="var(--ui-color-game-connect-four-canvas)"
            />
          }
        >
          <circle r="0.8" fill="var(--ui-color-game-connect-four-ink)" />
        </Show>
      </Show>
      <path
        d="M-2.8 1.8a3.4 3.4 0 0 0 5.6 0"
        fill="none"
        stroke="var(--ui-color-game-connect-four-muted)"
        stroke-width="0.5"
      />
    </g>
  );
}

/** Cobalt molded rack and stamped counters, lit from the upper left. */
export function DiscsIcon(): JSX.Element {
  const id = createUniqueId();
  const paint = (name: string) => `url(#${id}-${name})`;
  return (
    <>
      <IconPaints id={id} />
      <rect width="40" height="40" rx="8" fill={paint('rack')} />
      <rect
        x="1"
        y="1"
        width="38"
        height="37"
        rx="7"
        fill="none"
        stroke="var(--ui-color-game-connect-four-muted)"
        stroke-width="0.6"
      />
      {[0, 1, 2, 3].flatMap((row) =>
        [0, 1, 2, 3].map((column) => (
          <IconSocket row={row} column={column} paint={paint} />
        ))
      )}
    </>
  );
}
