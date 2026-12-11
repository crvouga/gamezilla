import { test } from '../../../storybook/browser-test';
import { timingTrace } from '../../../storybook/timing-trace';
import { solveAndRecover } from '../sokoban-overhaul/solve-and-recover';

const viewport = { width: 320, height: 740 };
test.use({
  viewport,
  video: { mode: 'retain-on-failure', size: viewport },
  trace: timingTrace,
});

// regression: sokoban-narrow-feedback-moves-controls
// regression: puzzle-solved-label-wraps-the-command-row
test('storybook integration: Sokoban overhaul solve and recover 320', async ({
  page,
}, info) => {
  await solveAndRecover(page, info, viewport);
});
