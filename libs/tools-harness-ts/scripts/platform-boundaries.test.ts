import { describe, expect, test } from 'bun:test';
import {
  isPlatformGoverned,
  PLATFORM_RULE_IDS,
  platformBoundaryViolations,
  platformSources,
} from './platform-boundaries';
import { PLATFORM_EXCEPTIONS } from './platform-exceptions';

const FEATURE = 'libs/example-client-ts';

function rulesHit(
  text: string,
  options: { pkgDir?: string; path?: string } = {}
): string[] {
  const violations = platformBoundaryViolations({
    pkgDir: options.pkgDir ?? FEATURE,
    files: [{ path: options.path ?? 'src/feature.tsx', text }],
    exceptions: [],
  });
  return violations.map((line) => /\[([a-z-]+)\]/.exec(line)?.[1] ?? line);
}

describe('platform-sdk-import', () => {
  test('a native SDK import in a feature is refused, in the device package it is the platform layer', () => {
    const text = "import { Haptics } from '@capacitor/haptics';";
    expect(rulesHit(text)).toEqual(['platform-sdk-import']);
    expect(rulesHit("await import('@capacitor/keyboard');")).toEqual([
      'platform-sdk-import',
    ]);
    expect(rulesHit(text, { pkgDir: 'pkgs/device-client-ts' })).toEqual([]);
  });

  test('ordinary imports are untouched', () => {
    expect(rulesHit("import { createSignal } from 'solid-js';")).toEqual([]);
  });
});

describe('router-import', () => {
  test('the router is reachable only through the AppRouter facade', () => {
    expect(rulesHit("import { useParams } from '@solidjs/router';")).toEqual([
      'router-import',
    ]);
    expect(
      rulesHit(
        "import { useRouter } from '@pkgs/ui-root-client-ts/app-router';"
      )
    ).toEqual([]);
    expect(
      rulesHit("import { useParams } from '@solidjs/router';", {
        pkgDir: 'pkgs/ui-root-client-ts',
      })
    ).toEqual([]);
  });
});

describe('viewport-read', () => {
  test.each([
    'const w = window.innerWidth;',
    'const h = globalThis.innerHeight;',
    'const v = window.visualViewport?.height;',
    "const q = window.matchMedia('(min-width: 600px)');",
    "const q = matchMedia('(prefers-reduced-motion)');",
    'const d = window.devicePixelRatio;',
    'const o = screen.orientation.type;',
  ])('%s is refused', (text) => {
    expect(rulesHit(text)).toContain('viewport-read');
  });

  test('a window handed in as a parameter is injected, not read from the globals', () => {
    expect(
      rulesHit('export const width = (window: Window) => window.innerWidth;')
    ).toEqual([]);
  });

  test('a local object that merely shares a name is not the browser', () => {
    expect(
      rulesHit('const screen = { width: 1 }; export const w = screen.width;')
    ).toEqual([]);
  });

  test('a web adapter package is the platform wall for the browser', () => {
    expect(
      rulesHit("window.addEventListener('storage', f);", {
        pkgDir: 'pkgs/secure-storage-web-client-ts',
      })
    ).toEqual([]);
    expect(
      rulesHit('navigator.vibrate(5);', {
        pkgDir: 'pkgs/secure-storage-web-client-ts',
      })
    ).toEqual(['direct-haptics']);
  });

  test('the design system owns the viewport', () => {
    expect(
      rulesHit('const w = window.innerWidth;', {
        pkgDir: 'pkgs/ui-root-client-ts',
      })
    ).toEqual([]);
  });
});

describe('platform-sniffing and direct-haptics', () => {
  test('user agent, platform and touch-point checks are refused', () => {
    expect(rulesHit('const ios = /iPhone/.test(navigator.userAgent);')).toEqual(
      ['platform-sniffing']
    );
    expect(rulesHit('const p = window.navigator.platform;')).toEqual([
      'platform-sniffing',
    ]);
    expect(rulesHit('const t = navigator.maxTouchPoints > 0;')).toEqual([
      'platform-sniffing',
    ]);
  });

  test('vibration goes through the haptics port', () => {
    expect(rulesHit('navigator.vibrate(10);')).toEqual(['direct-haptics']);
    expect(rulesHit('navigator.vibrate?.(10);')).toEqual(['direct-haptics']);
    expect(
      rulesHit('navigator.vibrate(10);', { pkgDir: 'pkgs/device-client-ts' })
    ).toEqual([]);
  });

  test('reading a language is not sniffing', () => {
    expect(rulesHit('const l = navigator.language;')).toEqual([]);
  });
});

describe('history-manipulation', () => {
  test.each([
    "history.pushState({}, '', '/x');",
    "window.history.replaceState({}, '', '/x');",
    'history.back();',
    'window.location.reload();',
    "location.assign('/x');",
    "window.location.href = '/x';",
    "window.location = '/x';",
  ])('%s is refused', (text) => {
    expect(rulesHit(text)).toContain('history-manipulation');
  });

  test('a router location and a local history object are not the browser', () => {
    expect(
      rulesHit(
        'const location = useLocation(); export const p = () => location.pathname;'
      )
    ).toEqual([]);
    expect(rulesHit('const history = createStack(); history.back();')).toEqual(
      []
    );
  });

  test('reading the url is allowed', () => {
    expect(rulesHit('const o = window.location.origin;')).toEqual([]);
  });
});

describe('gesture-recognizer', () => {
  test('pointer and touch listeners and handlers are refused outside the design system', () => {
    expect(rulesHit("el.addEventListener('pointerdown', start);")).toEqual([
      'gesture-recognizer',
    ]);
    expect(rulesHit("el.addEventListener('touchmove', move);")).toEqual([
      'gesture-recognizer',
    ]);
    expect(
      rulesHit('export const A = () => <Surface onPointerDown={start} />;')
    ).toEqual(['gesture-recognizer']);
  });

  test('semantic activation is not a gesture', () => {
    expect(rulesHit("el.addEventListener('keydown', onKey);")).toEqual([]);
    expect(rulesHit('export const A = () => <Button onPress={go} />;')).toEqual(
      []
    );
  });

  test('board packages that own a gesture may recognize it', () => {
    expect(
      rulesHit("el.addEventListener('pointerdown', start);", {
        pkgDir: 'pkgs/chess-board-root-client-ts',
      })
    ).toEqual([]);
  });
});

describe('global-listener', () => {
  test('listeners on window, document and visualViewport are refused', () => {
    expect(rulesHit("window.addEventListener('resize', f);")).toEqual([
      'global-listener',
    ]);
    expect(
      rulesHit("document.addEventListener('visibilitychange', f);")
    ).toEqual(['global-listener']);
    expect(rulesHit("globalThis.addEventListener('online', f);")).toEqual([
      'global-listener',
    ]);
  });

  test('a listener on an element the code owns, or on an injected target, is allowed', () => {
    expect(rulesHit("el.addEventListener('click', f);")).toEqual([]);
    expect(
      rulesHit(
        "export const on = (document: Document) => document.addEventListener('click', f);"
      )
    ).toEqual([]);
  });
});

describe('frame-loop', () => {
  test('animation frames and idle callbacks are scheduled through ports', () => {
    expect(rulesHit('requestAnimationFrame(tick);')).toEqual(['frame-loop']);
    expect(rulesHit('window.cancelAnimationFrame(id);')).toEqual([
      'frame-loop',
    ]);
    expect(rulesHit('requestIdleCallback(work);')).toEqual(['frame-loop']);
  });

  test('an injected scheduler with the same method name is fine', () => {
    expect(rulesHit('frames.requestAnimationFrame(tick);')).toEqual([]);
    expect(
      rulesHit(
        'export const run = (requestAnimationFrame: (f: () => void) => void) => requestAnimationFrame(tick);'
      )
    ).toEqual([]);
  });
});

describe('module-scope-cache', () => {
  test('an empty module-scope Map or Set that can only grow is refused', () => {
    expect(
      rulesHit('const seen = new Set<string>();', { path: 'src/a.ts' })
    ).toEqual(['module-scope-cache']);
    expect(
      rulesHit('const byId = new Map<string, number>();', { path: 'src/a.ts' })
    ).toEqual(['module-scope-cache']);
  });

  test('constant tables, readonly sentinels, weak maps and local caches are fine', () => {
    expect(rulesHit("const NAMES = new Set(['a', 'b']);")).toEqual([]);
    expect(
      rulesHit('const NONE: ReadonlyMap<string, number> = new Map();')
    ).toEqual([]);
    expect(rulesHit('const owners = new WeakMap<object, number>();')).toEqual(
      []
    );
    expect(
      rulesHit(
        'export function f() { const seen = new Set<string>(); return seen; }'
      )
    ).toEqual([]);
  });
});

describe('exceptions', () => {
  const text = "window.addEventListener('pagehide', f);";
  const files = [{ path: 'src/wall.ts', text }];

  test('a justified exception silences exactly its rule in exactly its file', () => {
    const exceptions = [
      {
        rule: 'global-listener',
        path: `${FEATURE}/src/wall.ts`,
        reason: 'composition entry',
      },
    ];
    expect(
      platformBoundaryViolations({ pkgDir: FEATURE, files, exceptions })
    ).toEqual([]);
    expect(
      platformBoundaryViolations({
        pkgDir: FEATURE,
        files: [{ path: 'src/other.ts', text }],
        exceptions,
      }).length
    ).toBeGreaterThan(0);
  });

  test('an exception whose violation is gone must be deleted', () => {
    const violations = platformBoundaryViolations({
      pkgDir: FEATURE,
      files: [{ path: 'src/wall.ts', text: 'export const a = 1;' }],
      exceptions: [
        {
          rule: 'global-listener',
          path: `${FEATURE}/src/wall.ts`,
          reason: 'composition entry',
        },
      ],
    });
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain('stale exception');
  });

  test('every registered exception names a real rule and a reason', () => {
    for (const exception of PLATFORM_EXCEPTIONS) {
      expect(PLATFORM_RULE_IDS).toContain(exception.rule);
      expect(exception.reason.length).toBeGreaterThan(10);
    }
  });
});

describe('messages and scope', () => {
  test('every violation names the file, the line, the rule and the approved alternative', () => {
    const [line] = platformBoundaryViolations({
      pkgDir: FEATURE,
      files: [
        { path: 'src/a.ts', text: 'const a = 1;\nnavigator.vibrate(5);' },
      ],
      exceptions: [],
    });
    expect(line).toMatch(
      /^libs\/example-client-ts\/src\/a\.ts:2: \[direct-haptics\] .+ — use .+HapticsPort/
    );
  });

  test('only client packages are governed, and only their production source', () => {
    expect(isPlatformGoverned('libs/spaces-client-ts')).toBe(true);
    expect(isPlatformGoverned('apps/product-client-ts')).toBe(true);
    expect(isPlatformGoverned('libs/spaces-harness-ts')).toBe(false);
    expect(isPlatformGoverned('libs/spaces-server-ts')).toBe(false);
    expect(
      platformSources([
        { path: 'src/a.ts', text: '' },
        { path: 'src/a.test.ts', text: '' },
        { path: 'src/a.stories.tsx', text: '' },
        { path: 'src/a.example.tsx', text: '' },
        { path: 'src/hand.checks.ts', text: '' },
        { path: 'tests/a.test.ts', text: '' },
      ]).map((file) => file.path)
    ).toEqual(['src/a.ts']);
  });
});

describe('direct-sound-playback rules', () => {
  const engine =
    "import { useOptionalSoundEngine } from '@pkgs/sounds-client-ts/solid';";

  test('a feature cannot reach the engine, the players or the sound table', () => {
    expect(rulesHit(engine)).toEqual(['direct-sound-playback']);
    expect(
      rulesHit(
        "import { createAudioPlayer } from '@pkgs/sounds-client-ts/solid';"
      )
    ).toEqual(['direct-sound-playback']);
    expect(
      rulesHit("import { Sounds } from '@pkgs/sounds-shared-ts/sound-id';")
    ).toEqual(['direct-sound-playback']);
    expect(
      rulesHit(
        "import { soundAssetUrls } from '@pkgs/sounds-shared-ts/sound-urls';"
      )
    ).toEqual(['direct-sound-playback']);
  });

  test('the packages that own sound may play it', () => {
    expect(rulesHit(engine, { pkgDir: 'libs/app-root-client-ts' })).toEqual([
      'direct-sound-playback',
    ]);
    expect(rulesHit(engine, { pkgDir: 'pkgs/sounds-client-ts' })).toEqual([]);
    expect(
      rulesHit(engine, { pkgDir: 'pkgs/design-system-client-ts' })
    ).toEqual([]);
    expect(rulesHit(engine, { pkgDir: 'pkgs/game-sensory-client-ts' })).toEqual(
      []
    );
    expect(
      rulesHit(engine, { pkgDir: 'pkgs/chess-board-root-client-ts' })
    ).toEqual([]);
  });
});

describe('direct-sound-playback preference and types', () => {
  test('type-only imports remain allowed while preference hooks stay inside sound owners', () => {
    expect(
      rulesHit(
        "import { useSoundsPreference } from '@pkgs/sounds-client-ts/solid';"
      )
    ).toEqual(['direct-sound-playback']);
    expect(
      rulesHit(
        "import { useOptionalSoundsPreference } from '@pkgs/sounds-client-ts/solid';"
      )
    ).toEqual(['direct-sound-playback']);
    expect(
      rulesHit(
        "import { SoundsPreferenceProvider } from '@pkgs/sounds-client-ts/solid';"
      )
    ).toEqual(['direct-sound-playback']);
    expect(
      rulesHit(
        "import { useOptionalAudioPlaybackPort } from '@pkgs/sounds-client-ts/solid';"
      )
    ).toEqual(['direct-sound-playback']);
    expect(
      rulesHit(
        "import type { SoundId } from '@pkgs/sounds-shared-ts/sound-id';"
      )
    ).toEqual([]);
    expect(
      rulesHit(
        "import type { SoundsPreference } from '@pkgs/sounds-client-ts/solid';"
      )
    ).toEqual([]);
  });
});

describe('navigation transition boundaries', () => {
  test('forbids direct startViewTransition calls across client packages', () => {
    const code = 'document.startViewTransition(() => update());';
    expect(rulesHit(code)).toEqual(['direct-view-transition']);
    expect(rulesHit(code, { pkgDir: 'libs/app-root-client-ts' })).toEqual([
      'direct-view-transition',
    ]);
    expect(rulesHit(code, { pkgDir: 'pkgs/ui-root-client-ts' })).toEqual([
      'direct-view-transition',
    ]);
  });

  test('forbids third-party animation library imports in client packages', () => {
    expect(rulesHit("import { motion } from 'framer-motion';")).toEqual([
      'animation-library-import',
    ]);
    expect(
      rulesHit("import { Transition } from 'solid-transition-group';", {
        pkgDir: 'pkgs/ui-root-client-ts',
      })
    ).toEqual(['animation-library-import']);
  });
});

describe('direct-clipboard and direct-geolocation', () => {
  test('clipboard access goes through ClipboardPort outside device owners', () => {
    expect(rulesHit('navigator.clipboard.writeText("hi");')).toEqual([
      'direct-clipboard',
    ]);
    expect(
      rulesHit('navigator.clipboard.writeText("hi");', {
        pkgDir: 'pkgs/device-client-ts',
      })
    ).toEqual([]);
  });

  test('geolocation access goes through GeolocationPort outside device/app-root walls', () => {
    expect(
      rulesHit('navigator.geolocation.getCurrentPosition(ok, err);')
    ).toEqual(['direct-geolocation']);
    expect(
      rulesHit('navigator.geolocation.getCurrentPosition(ok, err);', {
        pkgDir: 'libs/app-root-client-ts',
      })
    ).toEqual([]);
  });
});
