# Lazy route recovery readiness

This addendum records the route-download recovery row for
[self-service readiness](../../docs/SELF_SERVICE_READINESS.md). Concurrency
exception: the task owner requested a package-local addendum because other
quality tasks share the readiness matrix; that shared file is not edited here.

| Surface | Failure and next action | Saved work | Verification |
| --- | --- | --- | --- |
| Deferred screen download | Recognized browser module-download and Vite CSS-preload errors offer Reload app as the primary action. The message asks the person to check their connection first. Ordinary errors retain Try again. Go to Spaces remains available. | Reload uses the current URL and never invokes local-data reset. Already persisted work stays on the device. In-memory edits that were never saved are not guaranteed. | `tests/deferred-route.test.tsx` pins the literal production error, verifies the reload request, unchanged URL and local storage, and retains successful loading and ordinary retry coverage. `tests/crash-recovery.property.test.ts` covers browser error formats with generated URLs and ordinary errors with generated details. Story `screens-shell-crash--module-download-failed` exercises the primary action. |

Health run [46417970157](https://github.com/crvouga/gamezilla/actions/runs/46417970157)
recorded `Failed to fetch dynamically imported module:
https://www.gamezilla.app/assets/space-BtVpUQ6M.js` before the Numberlink journey
timed out waiting for the space screen. That log does not include the failed
asset request's status or establish deployment retention as the cause.

The confirmed recovery defect is that primary Try again invokes the same
import URL. A new document fetches the current asset graph and clears its
module map. Reload is user-initiated: there is no automatic reload loop during
an outage. Existing boundary telemetry continues to record the error.

The in-process regression proves the action selected by the real boundary;
it does not prove a successful network fetch after navigation, asset retention
across production releases, or that all of issue #406 is resolved. Browser
and Storybook verification belongs to hosted diagnostics.
