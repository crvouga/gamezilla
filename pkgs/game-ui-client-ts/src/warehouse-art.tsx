import type { JSX } from '@solidjs/web';

const slate = 'var(--ui-color-game-sokoban-canvas)';
const porcelain = 'var(--ui-color-game-sokoban-ink)';
const mint = 'var(--ui-color-game-sokoban-two)';
const amber = 'var(--ui-color-game-sokoban-one)';
const pine = 'var(--ui-color-game-sokoban-accent)';

/** All warehouse symbols share a 40-unit square, including the menu miniature. */
export function Porter(): JSX.Element {
  return (
    <g data-warehouse="porter" fill={porcelain}>
      <path d="M18 4h4v8h-4z" />
      <circle cx="20" cy="5" r="4" fill={amber} />
      <rect x="1" y="17" width="38" height="12" rx="4" fill={amber} />
      <path d="M9 31h9v5a3 3 0 0 1-3 3h-3a3 3 0 0 1-3-3zm13 0h9v5a3 3 0 0 1-3 3h-3a3 3 0 0 1-3-3z" />
      <rect x="5" y="10" width="30" height="24" rx="9" />
      <rect x="8" y="15" width="24" height="14" rx="6" fill={slate} />
      <path
        d="M15 21v3m10-3v3"
        stroke={mint}
        stroke-width="4"
        stroke-linecap="round"
      />
    </g>
  );
}

export function Freight(): JSX.Element {
  return (
    <g data-warehouse="freight">
      <rect
        x="1"
        y="1"
        width="38"
        height="38"
        rx="6"
        data-frame=""
        fill={amber}
      />
      <rect
        x="6"
        y="6"
        width="28"
        height="28"
        rx="2"
        fill={slate}
        data-panel=""
        fill-opacity=".52"
      />

      <path
        data-delivered=""
        display="none"
        d="m11 20 6 6 12-13"
        fill="none"
        stroke={mint}
        stroke-width="5"
        stroke-linecap="round"
        stroke-linejoin="round"
      />

      <path
        data-brace=""
        d="M6 6l28 28M6 34 34 6"
        stroke={pine}
        stroke-width="5"
      />
    </g>
  );
}

export function Dock(): JSX.Element {
  return (
    <g data-warehouse="dock" fill={mint}>
      <circle
        cx="20"
        cy="20"
        r="13"
        fill="none"
        stroke={mint}
        stroke-width="4"
        stroke-dasharray="14.42 6"
        transform="rotate(13 20 20)"
      />
      <path d="m20 14 6 6-6 6-6-6z" />
    </g>
  );
}
