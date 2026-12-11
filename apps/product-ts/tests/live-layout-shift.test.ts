import { expect, test } from 'bun:test';
import { runInNewContext } from 'node:vm';
import {
  assertPagesHeldStill,
  LIVE_LAYOUT_SHIFT_SCRIPT,
} from '@apps/product-ts/live-layout-shift';

function reportedBy(entry: object): readonly string[] {
  const lines: string[] = [];
  class Observer {
    static readonly supportedEntryTypes = ['layout-shift'];
    constructor(
      private readonly deliver: (list: { getEntries(): object[] }) => void
    ) {}
    observe(): void {
      this.deliver({ getEntries: () => [entry] });
    }
  }
  const page: Record<string, unknown> = {
    PerformanceObserver: Observer,
    Element: () => undefined,
    Node: () => undefined,
    location: { pathname: '/profile' },
    console: { error: (line: string) => lines.push(`[error] ${line}`) },
  };
  page['window'] = page;
  page['top'] = page;
  runInNewContext(LIVE_LAYOUT_SHIFT_SCRIPT, page);
  return lines;
}

const RECT = { x: 0, y: 0, width: 1, height: 1 };
const SHIFT = {
  value: 0.2,
  hadRecentInput: false,
  sources: [{ node: null, previousRect: RECT, currentRect: RECT }],
};

test('a shift on any page fails the journey and names the screen', () => {
  const console = reportedBy(SHIFT);
  expect(() => assertPagesHeldStill([null, { console }])).toThrow('/profile');
});

test("a shift the person's own input caused passes", () => {
  expect(reportedBy({ ...SHIFT, hadRecentInput: true })).toEqual([]);
});

test('a page that held still passes', () => {
  expect(() =>
    assertPagesHeldStill([{ console: ['[error] other'] }])
  ).not.toThrow();
});

test('only the exact known pages may shift', () => {
  const shifting = (path: string): (() => void) => {
    const line = `[error] [layout-shift] ${path} Layout shifted by 0.2000: div`;
    return () => assertPagesHeldStill([{ console: [line] }]);
  };
  expect(shifting('/space/abc')).not.toThrow();
  expect(shifting('/space/abc/members')).toThrow();
  expect(shifting('/more/account/methods')).toThrow();
});
