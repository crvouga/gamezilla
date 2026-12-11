import { expect, test } from 'bun:test';
import { createFitObserver } from '@pkgs/ui-root-client-ts/observe-element-resize';

test('a change inside a fitted element settles the fit before the next layout', async () => {
  const frames = new Map<number, FrameRequestCallback>();
  let serial = 0;
  const view = {
    requestAnimationFrame: (callback: FrameRequestCallback) => {
      frames.set(++serial, callback);
      return serial;
    },
    cancelAnimationFrame: (id: number) => {
      frames.delete(id);
    },
  };
  const runFrames = () => {
    for (const [id, callback] of [...frames]) {
      frames.delete(id);
      callback(0);
    }
  };
  const panel = document.createElement('div');
  panel.dataset['shown'] = 'false';
  document.body.append(panel);
  const reads: string[] = [];
  const observer = createFitObserver(view, () => {
    reads.push(panel.dataset['shown'] ?? '');
    return reads.length;
  });
  observer?.observe(panel);
  try {
    runFrames();
    reads.length = 0;
    panel.dataset['shown'] = 'true';
    panel.append(document.createElement('span'));
    await Promise.resolve();
    expect(reads[0]).toBe('true');
    expect(reads.length).toBeGreaterThan(0);
    observer?.disconnect();
    reads.length = 0;
    panel.dataset['shown'] = 'false';
    await Promise.resolve();
    runFrames();
    expect(reads).toEqual([]);
  } finally {
    observer?.disconnect();
    panel.remove();
  }
});
