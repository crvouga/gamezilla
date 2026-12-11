// @io-wall-ok timers
import { openBrowserTab } from '../src/live-browser-tab';

type Size = { readonly width: number; readonly height: number };

type Visit = { readonly path: string; readonly size: Size };

type Tab = Awaited<ReturnType<typeof openBrowserTab>>;

export const ROUTE_SIZES: readonly Size[] = [
  { width: 390, height: 844 },
  { width: 844, height: 390 },
  { width: 820, height: 1180 },
  { width: 1440, height: 900 },
];

const TABS = 4;
const SETTLE_MS = 3_000;
const RATES = [1, 4] as const;

export function routeVisits(
  paths: readonly string[],
  sizes: readonly Size[] = ROUTE_SIZES
): readonly Visit[] {
  return paths.flatMap((path) => sizes.map((size) => ({ path, size })));
}

async function look(tab: Tab, url: string, rate: number): Promise<void> {
  await tab.view.cdp('Emulation.setCPUThrottlingRate', { rate });
  await tab.view.navigate(url);
  await Bun.sleep(SETTLE_MS);
  await tab.layout.settle();
}

async function visitShifts(
  origin: string,
  visit: Visit
): Promise<readonly string[]> {
  const tab = await openBrowserTab({ webOrigin: origin, apiOrigin: origin });
  try {
    await tab.view.cdp('Emulation.setDeviceMetricsOverride', {
      ...visit.size,
      deviceScaleFactor: 1,
      mobile: false,
    });
    for (const rate of RATES)
      await look(tab, new URL(visit.path, origin).href, rate);
    const { width, height } = visit.size;
    return tab.layout
      .problems()
      .map(
        (problem) =>
          `${visit.path} at ${String(width)}x${String(height)}:\n${problem}`
      );
  } finally {
    await tab.close();
  }
}

export async function routeShiftFailures(
  origin: string,
  paths: readonly string[]
): Promise<readonly string[]> {
  if (paths.length === 0) return ['no app route was visited'];
  const visits = routeVisits(paths);
  const lanes = Array.from({ length: TABS }, async (_, lane) => {
    const failures: string[] = [];
    for (const visit of visits.filter((_visit, at) => at % TABS === lane))
      failures.push(...(await visitShifts(origin, visit)));
    return failures;
  });
  return (await Promise.all(lanes)).flat();
}
