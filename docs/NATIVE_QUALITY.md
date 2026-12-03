# Native-quality architecture

A feature declares a screen, a button, a list or a navigation action and gets the
native behavior from the layer that owns it. Feature code never implements
gestures, viewport math, history, haptics, sound, platform detection or global
listeners. The rules below are enforced by `lint`, not by this document.

The primary client is a phone's browser, installed as a web app
([`README.md`](../README.md)); there is no Capacitor layer. A native shell would
implement the same ports in `@pkgs/device-client-ts`.

## Where each concern lives

| Concern | Use | Owner |
| --- | --- | --- |
| Screens, layout, safe areas, scrolling | `ScreenBase`, `ScreenBodyScrollView`, `ScrollView` | `@pkgs/ui-root-client-ts` |
| Navigation and history | `useRouter()`, `usePathname()`, `useLocalSearchParams()` from `@pkgs/ui-root-client-ts/app-router` | `@pkgs/ui-root-client-ts` |
| Scroll position across navigation | automatic on a screen's main scroller (`restorePosition`) | `scroll.ts` |
| Pointer, touch and wheel gestures | design-system primitives; board packages own their board's gesture | `@pkgs/ui-root-client-ts`, `pkgs/*-board-*-client-ts` |
| Motion timing and easing | `--ui-duration-*`, `--ui-easing-*` tokens | `design-literals.ts` |
| Haptics | `useHaptics()` through a primitive; the policy throttles repeats | `@pkgs/device-shared-ts/haptic-policy` |
| Sound | name what happened: a design-system component or `useUiCue`, a game's `cues`; the theme in the composition root picks the sound | `@pkgs/ui-root-client-ts` cues, `@pkgs/sounds-shared-ts/docs/SOUND_STYLE_GUIDE.md` |
| App foreground, background, online | `useAppLifecycle()` | `@pkgs/device-client-ts` |
| Clipboard, network, motion preference, user agent | the device ports | `@pkgs/device-client-ts` |
| Bounded caches | `createBoundedCache` | `@pkgs/ui-root-shared-ts/bounded-cache` |

## What `lint` refuses in a client package

`libs/tools-harness-ts/scripts/platform-boundaries.ts` parses each client
package's production source and reports, with the file, line and the approved
alternative:

- `platform-sdk-import`: `@capacitor/*`, `@ionic/*` and other native SDKs outside the device package.
- `router-import`: `@solidjs/router` outside the design system and the composition root.
- `viewport-read`: `innerWidth`, `matchMedia`, `visualViewport`, `screen.*`.
- `platform-sniffing`: `navigator.userAgent`, `platform`, `maxTouchPoints`.
- `direct-haptics`: `navigator.vibrate`.
- `direct-sound-playback`: the sound engine, audio players, sound ids and URLs outside the packages that own sound; reading `useSoundsPreference` is allowed.
- `history-manipulation`: `history.pushState`, `location.assign`, `location.reload`, assigning `location`.
- `gesture-recognizer`: pointer, touch and wheel listeners and handlers.
- `global-listener`: `addEventListener` on `window`, `document`, `globalThis`.
- `frame-loop`: `requestAnimationFrame`, `requestIdleCallback`.
- `module-scope-cache`: an empty module-scope `Map` or `Set` that can only grow.

A name that the file itself declares (a parameter `window`, a local `history`) is
not the browser global, so injected dependencies pass. `*-web-client-ts` packages
are the browser adapters. The remaining legitimate boundary files are listed with
a reason in `platform-exceptions.ts`; an entry whose violation disappears fails
lint until it is deleted. Raw elements, `class` / `style`, raw colors, off-grid
steps, raw durations and easings are enforced by `design-composition.ts`,
`design-vocabulary.ts` and `design-literals.ts`.

## Performance budgets

`apps/product-ts/scripts/bundle-budget.ts` runs in Release on the built web
`dist`, before upload (`bun run verify:bundle-budget`). Sizes are decoded bytes.
Each limit is the measured size plus headroom, so growth fails with the budget
named and the overshoot.

| Budget | Measured | Limit |
| --- | --- | --- |
| Everything the first HTML references (scripts, styles, fonts) | 950,083 | 1,100,000 |
| The application chunk `main-*.js` loaded before the app is usable | 1,110,890 | 1,150,000 |
| The application chunk and every chunk it imports statically (startup closure) | 2,697,232 | 2,700,000 |
| Any single deferred chunk | 575,243 | 600,000 |

Field targets for launch, input, screen open, layout shift and idle cost are
`EXPERIENCE_TARGETS` in `@pkgs/observability-root-shared-ts`; they are measured
on real sessions by `@pkgs/observability-root-client-ts`.

## Not built yet

These are product decisions or need device evidence, so they are not in the code:

- Interactive swipe-back and animated push and pop. Screens unmount on a route change and nothing animates between them.
- Keeping recently visited screens alive, and independent per-tab histories.
- `viewport-fit=cover` for `apps/product-client-ts`. Only top and bottom insets are padded; turning it on needs a landscape check on a notched device first.
- VoiceOver and real-device runs on iOS.
