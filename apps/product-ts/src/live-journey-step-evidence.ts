import { writeUtf8 } from '@pkgs/object-store-root-shared-ts/helpers';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import { captureLiveBoardGeometry } from './live-board-geometry';

type Step = { readonly keyword: string; readonly text: string };

export type JourneyStepView = {
  evaluate(script: string): Promise<unknown>;
  screenshot(options: { encoding: 'buffer' }): Promise<Uint8Array>;
};

export type JourneyStepRecorder = <T>(
  step: Step,
  run: () => Promise<T>
) => Promise<T>;

export function createJourneyStepRecorder(
  scenarioId: string,
  store: ObjectStore | null,
  view: () => JourneyStepView | null
): JourneyStepRecorder {
  let sequence = 0;
  return async (step, run) => {
    const index = ++sequence;
    const result = await run();
    if (store === null) return result;
    const current = view();
    const key = `${scenarioId}/steps/${String(index).padStart(4, '0')}`;
    const screenshot = current === null ? null : `${key}.png`;
    let url: string | null = null;
    if (current !== null && screenshot !== null) {
      const location = new URL(String(await current.evaluate('location.href')));
      url = `${location.origin}${location.pathname}`;
      await store.put(
        screenshot,
        await current.screenshot({ encoding: 'buffer' }),
        'image/png'
      );
    }
    await writeUtf8(
      store,
      `${key}.json`,
      JSON.stringify({
        scenarioId,
        index,
        action: `${step.keyword.trim()} ${step.text}`,
        status: 'passed',
        url,
        screenshot,
      })
    );
    return result;
  };
}

export function createJourneyBoardCapture(
  scenarioId: string,
  store: ObjectStore
) {
  let captured = false;
  return async (view: JourneyStepView, action: string): Promise<void> => {
    if (captured) return;
    const visible = await view.evaluate(`Array.from(document.querySelectorAll(
      '[data-game-board], [data-testid="game-session-board"], [data-testid="chess-puzzle-board-frame"]'
    )).some(board => {
      if (board.querySelector('[data-stage="reconnecting"]')) return false;
      const { width, height, top, bottom } = board.getBoundingClientRect();
      return width > 0 && height > 0 && top < innerHeight && bottom > 0;
    })`);
    if (!visible || captured) return;
    captured = true;
    const record = createJourneyStepRecorder(
      `${scenarioId}.board`,
      store,
      () => view
    );
    await record(
      { keyword: 'Board after', text: action },
      async () => undefined
    );
    await captureLiveBoardGeometry(view, store, scenarioId);
  };
}
