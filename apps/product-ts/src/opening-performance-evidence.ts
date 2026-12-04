import { processLifecycle } from '@pkgs/os-server-ts/process-lifecycle';
import type { Device } from './live-browser';

export async function reportOpeningPerformance(
  view: Device['view'],
  profile: 'fresh' | 'returning'
): Promise<void> {
  const evidence: unknown = await view.evaluate(`JSON.stringify({
    navigation: performance.getEntriesByType('navigation').map(entry => entry.toJSON()),
    paint: performance.getEntriesByType('paint').map(entry => entry.toJSON()),
    layoutShifts: globalThis.__openingShifts ?? [],
    marks: globalThis.__openingMarks ?? {},
    resources: performance.getEntriesByType('resource').slice(0, 40).map(entry => ({
      path: new URL(entry.name).pathname,
      initiatorType: entry.initiatorType,
      startTime: entry.startTime,
      responseStart: entry.responseStart,
      responseEnd: entry.responseEnd,
      duration: entry.duration
    }))
  })`);
  processLifecycle().writeOutput(
    `App opening performance (${profile}): ${evidence}\n`
  );
}
