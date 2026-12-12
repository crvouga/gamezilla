export type EnforcementPoint = {
  readonly file: string;
  readonly holds: readonly string[];
  readonly why: string;
};

export const LAYOUT_ENFORCEMENT: readonly EnforcementPoint[] = [
  {
    file: 'pkgs/ui-root-harness-ts/storybook/browser-test.ts',
    holds: [
      'trackBrowserLayout(browser)',
      "{ scope: 'worker', auto: true }",
      '{ auto: true },\n  ],\n});',
      'await requireStableLayout(tracker, info);',
      'if (problems.length === 0) return;',
      'throw new LayoutStabilityError(problems);',
    ],
    why: 'every browser check measures layout and fails on any shift',
  },
  {
    file: 'pkgs/ui-root-harness-ts/storybook/layout-stability-tracker.ts',
    holds: [
      'context.addInitScript({ content: layoutStabilityScript() })',
      'LAYOUT_STABILITY_BINDING',
      'has no layout stability instrumentation',
      'await connectPlayInput(context);',
      'await readScriptlessFrame(frame)',
    ],
    why: 'the monitor starts before any page script and a page without it fails',
  },
  {
    file: 'pkgs/ui-root-harness-ts/storybook/playwright.config.ts',
    holds: ["'./layout-stability-reporter.ts'", 'layout-stability.checks.ts'],
    why: 'a check that passes without measuring fails the run, and the negative controls run',
  },
  {
    file: 'pkgs/ui-root-harness-ts/storybook/main.ts',
    holds: ['realPlayInput,', "name: 'real-play-input'"],
    why: 'stories press and type with real browser input, so Chrome alone decides what followed input',
  },
  {
    file: 'pkgs/ui-root-harness-ts/package.json',
    holds: [
      "playwright test -c storybook/playwright.config.ts --grep 'storybook integration|",
    ],
    why: 'the negative controls run on every pull request',
  },
  {
    file: 'pkgs/ui-testing-bun-webview-server-ts/src/chrome-layout-watch.ts',
    holds: [
      'Page.addScriptToEvaluateOnNewDocument',
      'source: layoutStabilityScript()',
      'if (problems.length > 0) throw new LayoutStabilityError(problems);',
    ],
    why: 'the running app is measured from its first script',
  },
  {
    file: 'apps/product-ts/src/live-browser-tab.ts',
    holds: [
      'const layout = await watchViewLayout(',
      'return watchChromeLayout(',
      '\n    layout,\n',
    ],
    why: 'every live browser tab is measured',
  },
  {
    file: 'pkgs/ui-testing-bun-webview-server-ts/src/chrome-frame-monitor.ts',
    holds: [
      'export const FROZEN_FRAME_MS = 100;',
      "['long-animation-frame', 'longtask']",
      '.observe({ type, buffered: true })',
    ],
    why: 'every frame of a tenth of a second or more is seen, from the first script on',
  },
  {
    file: 'pkgs/ui-testing-bun-webview-server-ts/src/chrome-frame-watch.ts',
    holds: [
      'Page.addScriptToEvaluateOnNewDocument',
      'if (frame.durationMs < FROZEN_FRAME_MS) return;',
      'throw new MainThreadFreezeError(problems);',
    ],
    why: 'any frame that blocks the main thread for a tenth of a second fails the browser test',
  },
  {
    file: 'pkgs/ui-testing-bun-webview-server-ts/src/browser-process-server.ts',
    holds: [
      'throwFrameProblems(device.frames);',
      'if (continuesTheTest(call)) throwWatchedProblems(current);',
    ],
    why: 'a freeze fails the next step and the close of every browser test',
  },
  {
    file: 'pkgs/ui-testing-bun-webview-server-ts/src/native-browser-boot.ts',
    holds: ['await openFrames(view, serializedOpener, options.initialUrl)'],
    why: 'every spec browser watches main-thread frames',
  },
  {
    file: 'apps/product-ts/src/live-browser-tab.ts',
    holds: ['const frames = await watchViewFrames(', '\n    frames,\n'],
    why: 'every live journey browser tab watches main-thread frames',
  },
  {
    file: 'libs/app-root-client-ts/src/perf-assertions.ts',
    holds: ['frozenFrame: 100,'],
    why: 'development builds crash on a frame that blocks the main thread for a tenth of a second',
  },
  {
    file: 'libs/app-root-client-ts/src/long-frame-assertion.ts',
    holds: ["'long-animation-frame'"],
    why: 'development builds crash on a frame that blocks the main thread for a tenth of a second',
  },
  {
    file: 'apps/product-ts/src/root.ts',
    holds: ['installLayoutStabilityMonitor(\n  window,'],
    why: 'the app is measured before it starts',
  },
  {
    file: 'apps/product-ts/scripts/lighthouse-audit.ts',
    holds: [
      '...layoutShiftFailures(audited)',
      'lighthouse@13.7.0',
      'of auditRuns()',
      'await routeShiftFailures(site.url, await liveScreenPaths())',
      '      ...shifted,',
    ],
    why: 'Lighthouse fails on any raw layout shift in any run',
  },
  {
    file: 'apps/product-ts/scripts/lighthouse-layout-shift.ts',
    holds: ['return shift === 0\n', 'did not measure', 'was never audited'],
    why: 'Lighthouse fails on any raw layout shift in any run',
  },
  {
    file: 'apps/product-ts/scripts/lighthouse-route-shift.ts',
    holds: [
      'await openBrowserTab(',
      'await tab.layout.settle();',
      'await visitShifts(origin, visit)',
      "return ['no app route was visited'];",
    ],
    why: 'every route of the built app loads without a layout shift',
  },
  {
    file: 'apps/product-ts/package.json',
    holds: ['"lighthouse": "bun run scripts/lighthouse-audit.ts"'],
    why: 'the Lighthouse task runs the audit',
  },
  {
    file: 'libs/harness-ts/src/launch-actor.ts',
    holds: [
      'failures.find(isLayoutStabilityError)',
      'if (shifted !== undefined) throw shifted;',
      'failures.find(isMainThreadFreezeError)',
    ],
    why: 'a live spec fails when a page it opened shifted',
  },
  {
    file: 'libs/app-root-client-ts/src/start-browser-observability.ts',
    holds: ['reportLayoutStability({', 'installLayoutStabilityMonitor(window'],
    why: 'production reports layout shifts',
  },
  {
    file: 'libs/tools-harness-ts/scripts/lint-package.ts',
    holds: ['layoutStabilityOk(pkg, [...sources, ...stylesheets])'],
    why: 'every package lint checks layout stability',
  },
  {
    file: 'libs/tools-harness-ts/scripts/lint-package-source-rules.ts',
    holds: [
      '...layoutStabilityViolations(files)',
      '...layoutGeometryViolations(files)',
      '...layoutEnforcementViolations(',
    ],
    why: 'every package lint checks layout stability',
  },
  {
    file: 'libs/tools-harness-ts/scripts/verify-profile.ts',
    holds: ["'@apps/product-ts#lighthouse'"],
    why: 'the nightly performance suite audits layout shift',
  },
];

export function layoutEnforcementViolations(
  pkg: string,
  read: (path: string) => string | undefined
): readonly string[] {
  return LAYOUT_ENFORCEMENT.filter(({ file }) =>
    file.startsWith(`${pkg}/`)
  ).flatMap(({ file, holds, why }) => {
    const text = read(file);
    if (text === undefined) return [`${file}: is missing — ${why}`];
    return holds
      .filter((held) => !text.includes(held))
      .map((held) => `${file}: must keep \`${held.trim()}\` — ${why}`);
  });
}
