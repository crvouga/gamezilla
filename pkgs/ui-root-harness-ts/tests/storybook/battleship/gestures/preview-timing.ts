// @io-wall-ok clock timers
import type { Locator, TestInfo } from '@playwright/test';

export async function observePreview(grid: Locator) {
  await grid.evaluate((root) => {
    const stopListening = new AbortController();
    const watchPreviewAfterCarrierMove = (e: PointerEvent) => {
      if (!(e instanceof PointerEvent) || !e.buttons) return;
      const cell = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest('[data-cell]')
        ?.getAttribute('data-cell');
      if (cell !== 'c2') return;
      stopListening.abort();
      performance.mark('carrier-move');
      const read = () => {
        if (
          root.querySelectorAll('[data-emphasis="preview"]').length !== 5 ||
          !root.querySelector('[data-cell="a2"][data-emphasis="preview"]')
        )
          return;
        observer.disconnect();
        requestAnimationFrame(() =>
          requestAnimationFrame(() => performance.mark('carrier-preview-frame'))
        );
      };
      const observer = new MutationObserver(read);
      observer.observe(root, {
        attributes: true,
        subtree: true,
        attributeFilter: ['data-emphasis'],
      });
      read();
    };
    window.addEventListener('pointermove', watchPreviewAfterCarrierMove, {
      capture: true,
      signal: stopListening.signal,
    });
  });
}
export async function savePreviewTime(grid: Locator, info: TestInfo) {
  const page = grid.page();
  await page.waitForFunction(
    () => performance.getEntriesByName('carrier-preview-frame').length > 0
  );
  const duration = await page.evaluate(
    () =>
      performance.measure(
        'move-to-preview',
        'carrier-move',
        'carrier-preview-frame'
      ).duration
  );
  await info.attach('preview-timing', {
    body: JSON.stringify({
      durationMs: duration,
      from: 'pointermove entering C2',
      through: 'two frames after all five Carrier cells preview at A2–E2',
    }),
    contentType: 'application/json',
  });
}
