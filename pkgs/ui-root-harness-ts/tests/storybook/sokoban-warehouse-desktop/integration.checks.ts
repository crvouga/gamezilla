import { test } from '../../../storybook/browser-test';
import { inspectWarehouse } from '../sokoban-warehouse/inspect-warehouse';

const viewport = { width: 1440, height: 900 };
test.use({
  viewport,
  hasTouch: false,
  video: { mode: 'retain-on-failure', size: viewport },
  trace: 'retain-on-failure',
});

test('storybook integration: Sokoban desktop wheel passthrough, keyboard push and undo', async ({
  page,
}, info) => {
  await inspectWarehouse(page, info, 'desktop');
});
