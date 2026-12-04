// @io-wall-ok build
export type RenderLayer =
  | 'squares'
  | 'pieces'
  | 'arrows'
  | 'feedback'
  | 'ghost';

const LAYERS: readonly RenderLayer[] = [
  'squares',
  'pieces',
  'arrows',
  'feedback',
  'ghost',
];

function emptyCounts(): Record<RenderLayer, number> {
  return {
    squares: 0,
    pieces: 0,
    arrows: 0,
    feedback: 0,
    ghost: 0,
  };
}

export type RenderCounter = {
  bump(layer: RenderLayer): void;
  snapshot(): Readonly<Record<RenderLayer, number>>;
  reset(): void;
};

export function createRenderCounter(enabled: boolean): RenderCounter {
  const counts = emptyCounts();
  if (!enabled) {
    return {
      bump: (_layer: RenderLayer) => undefined,
      snapshot: () => counts,
      reset: () => undefined,
    };
  }
  return {
    bump(layer) {
      counts[layer] += 1;
    },
    snapshot() {
      return { ...counts };
    },
    reset() {
      for (const layer of LAYERS) counts[layer] = 0;
    },
  };
}

declare global {
  var __CHESS_BOARD_DEV__: boolean | undefined;
}

export function isChessBoardDevInstrumentation(): boolean {
  const devMode: unknown = Reflect.get(import.meta.env, 'DEV');
  const isDev = devMode === true || devMode === 'true';
  return isDev && globalThis.__CHESS_BOARD_DEV__ === true;
}

const liveCounts = createRenderCounter(true);

export function bumpChessBoardRender(layer: RenderLayer): void {
  if (!isChessBoardDevInstrumentation()) return;
  liveCounts.bump(layer);
}

export function chessBoardRenderSnapshot(): Readonly<
  Record<RenderLayer, number>
> {
  return liveCounts.snapshot();
}

export function resetChessBoardRenderCounts(): void {
  liveCounts.reset();
}
