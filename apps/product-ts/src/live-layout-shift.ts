// @io-wall-ok environment
import {
  layoutShiftMessage,
  observeLayoutShifts,
} from '@pkgs/assert-root-shared-ts/layout-shift';

const MARK = '[layout-shift]';

export const LIVE_LAYOUT_SHIFT_SCRIPT = `(() => {
  if (window.top !== window) return;
  ${layoutShiftMessage.toString()}
  (${observeLayoutShifts.toString()})((shift) =>
    console.error('${MARK} ' + location.pathname + ' ' + ${layoutShiftMessage.name}(shift)));
})()`;

const KNOWN_SHIFTING_PAGES = [/^\/space\/[^/]+$/, /^\/more\/account$/];

type Page = { readonly console: readonly string[] };

function isEnforced(line: string): boolean {
  const after = line.slice(line.indexOf(MARK) + MARK.length).trimStart();
  const path = after.split(' ', 1)[0] ?? '';
  return !KNOWN_SHIFTING_PAGES.some((page) => page.test(path));
}

export function assertPagesHeldStill(pages: readonly (Page | null)[]): void {
  const shifts = pages.flatMap((page) =>
    (page?.console ?? []).filter(
      (line) => line.includes(MARK) && isEnforced(line)
    )
  );
  if (shifts.length === 0) return;
  throw new Error(
    `The layout shifted ${String(shifts.length)} times:\n  ${[...new Set(shifts)].join('\n  ')}`
  );
}

type JourneyPages = {
  readonly host: Page | null;
  readonly guest: Page | null;
  readonly previousPeers: readonly Page[];
};

export function assertReleaseHeldStill(pages: JourneyPages): void {
  if (process.env['SPEC_WORLD'] !== 'release') return;
  assertPagesHeldStill([pages.host, pages.guest, ...pages.previousPeers]);
}
