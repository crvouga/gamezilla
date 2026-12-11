import { test } from '../../../storybook/browser-test';
import { inspectWarehouse } from './inspect-warehouse';

const viewport = { width: 390, height: 844 };
test.use({
  viewport,
  hasTouch: true,
  video: { mode: 'retain-on-failure', size: viewport },
  trace: 'retain-on-failure',
});

// regression: sokoban-motion-global-in-view-mode
test('storybook integration: Sokoban touch board inspection, push and undo', async ({
  page,
}, info) => {
  await inspectWarehouse(page, info, 'touch');
});
