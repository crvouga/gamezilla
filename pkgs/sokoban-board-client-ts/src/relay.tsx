import { sokobanSymbols } from '@pkgs/game-ui-client-ts/game-tile/puzzle-art';
import { symbol, warehouseArt } from './piece';

const mint = 'var(--ui-color-game-sokoban-two)';
const ink = 'var(--ui-color-game-sokoban-ink)';
const slate = 'var(--ui-color-game-sokoban-canvas)';
const amber = 'var(--ui-color-game-sokoban-one)';

function robot(second: boolean, active: boolean) {
  return symbol(() => (
    <g data-partner={second ? 'two' : 'one'} data-pilot={String(active)}>
      <sokobanSymbols.Porter />
      <path
        fill={second ? mint : amber}
        stroke={slate}
        stroke-width="1.5"
        d="M23 1h15v15H23z"
      />
      <path
        fill="none"
        stroke={slate}
        stroke-width="2.6"
        d={second ? 'M27 6q0-3 4-2 5 1 1 5l-4 3h7' : 'M28 7l3-3v9'}
      />
    </g>
  ));
}
function cargo(ice: boolean) {
  return symbol(() => (
    <g data-load={ice ? 'ice' : 'heavy'}>
      <sokobanSymbols.Freight />
      <path
        data-brace=""
        fill="none"
        stroke={ice ? mint : amber}
        stroke-width="3.2"
        stroke-linecap="round"
        d={
          ice
            ? 'M20 9v22M10 15l20 10M10 25l20-10M16 12l4 3 4-3M16 28l4-3 4 3'
            : 'M10 20h20M10 16v8M15 12v16M25 12v16M30 16v8'
        }
      />
    </g>
  ));
}
function portal(second: boolean) {
  return symbol(() => (
    <g stroke={second ? amber : mint} stroke-width="3" fill="none">
      <ellipse cx="20" cy="20" rx="12" ry="17" transform="rotate(28 20 20)" />
      <path
        d={second ? 'M17 22l5-9m-3 14 5-9' : 'M16 26l8-12'}
        stroke-width="4"
      />
    </g>
  ));
}
export const relayArt = {
  '1': robot(false, false),
  '2': robot(true, false),
  self1: robot(false, true),
  self2: robot(true, true),
  $: warehouseArt.object,
  '.': warehouseArt.goal,
  H: cargo(false),
  '~': cargo(true),
  '0': portal(false),
  '9': portal(true),
  '!': symbol(() => (
    <g fill={amber}>
      <rect x="5" y="26" width="30" height="6" rx="2" />
      <path d="M16 6h8v8h6L20 24 10 14h6z" />
    </g>
  )),
  '|': symbol(() => (
    <path
      fill="none"
      stroke={amber}
      stroke-width="5"
      d="M4 6h32M4 34h32M10 6v28M20 6v28M30 6v28"
    />
  )),
  open: symbol(() => (
    <path fill="none" stroke={mint} stroke-width="4" d="M4 5h32M4 35h32" />
  )),
  k: symbol(() => (
    <g fill="none" stroke={amber} stroke-width="5">
      <circle cx="14" cy="14" r="8" />
      <path d="M20 20l14 14m-8-8 5-5m0 10 5-5" />
    </g>
  )),
  D: symbol(() => (
    <g>
      <path
        stroke={ink}
        stroke-width="4"
        fill="none"
        d="M12 18v-5a8 8 0 0 1 16 0v5"
      />
      <rect fill={amber} x="6" y="16" width="28" height="20" rx="4" />
      <path stroke={slate} stroke-width="5" d="M20 22v8" />
    </g>
  )),
};
