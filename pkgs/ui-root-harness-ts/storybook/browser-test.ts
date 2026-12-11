import { LayoutStabilityError } from '@pkgs/layout-stability-shared-ts/layout-stability';
import { test as base, type TestInfo } from '@playwright/test';
import { LAYOUT_STABILITY_ANNOTATION } from './layout-stability-annotation';
import {
  type LayoutStabilityTracker,
  trackBrowserLayout,
} from './layout-stability-tracker';

export { expect } from '@playwright/test';

type TestFixtures = { readonly layoutStability: LayoutStabilityTracker };
type WorkerFixtures = {
  readonly layoutObserver: ReturnType<typeof trackBrowserLayout>;
};

async function requireStableLayout(
  tracker: LayoutStabilityTracker,
  info: TestInfo
): Promise<void> {
  await tracker.settle();
  const problems = tracker.problems();
  info.annotations.push({
    type: LAYOUT_STABILITY_ANNOTATION,
    description: `${String(tracker.measured())} documents measured`,
  });
  if (problems.length === 0) return;
  await info.attach('layout-shifts', {
    body: JSON.stringify(tracker.violations(), null, 2),
    contentType: 'application/json',
  });
  throw new LayoutStabilityError(problems);
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
  layoutObserver: [
    async ({ browser }, use) => {
      await use(trackBrowserLayout(browser));
    },
    { scope: 'worker', auto: true },
  ],
  layoutStability: [
    async ({ layoutObserver, context }, use, info) => {
      const tracker = layoutObserver.begin();
      void context;
      await use(tracker);
      await requireStableLayout(tracker, info);
    },
    { auto: true },
  ],
});
