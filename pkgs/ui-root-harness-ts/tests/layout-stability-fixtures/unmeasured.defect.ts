import { test } from '@playwright/test';

test('a test that bypasses the shared fixture is refused by the run', async ({
  page,
}) => {
  await page.setContent('<main>Unmeasured</main>');
});
