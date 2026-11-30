# Connect Four menu verification readiness

This addendum follows [the readiness standard](../../../docs/SELF_SERVICE_READINESS.md).
Concurrency exception: the shared readiness matrix is owned by simultaneous
work, so this task records its evidence here instead of editing that hot file.

## Existing experience

The `screens-game-home--shared-choices` story renders the production game menu.
Its integration check opens the literal Connect Four state at 390 × 844,
470 × 1133 and 1280 × 800. It checks the exact destination names and order,
direct access without a More button, identity geometry and the bytes of the
friends and bot artwork.

## Repair and evidence

Nightly [46427386979](https://github.com/crvouga/gamezilla/actions/runs/46427386979)
at `324287662664f14e19ebbee322defd7932241d54` failed all three menu cases
because the check still expected retired destination names. The repair aligns
the exact copy and artwork selectors with the current production story; it
changes no player behavior or geometry and removes no assertion.

The registered regression is `game-home-retired-menu-labels`. Hosted results
for the repaired revision are recorded in the pull request, rather than
described as passed before execution.

## Limits

This presentational integration check does not prove matchmaking, payments,
account deletion, synchronization or recovery. Loading, failure, preservation,
permissions and retries are unchanged by this verification-only repair.

The same Nightly run's browser partition 4 failed during Word Tiles account
deletion setup: Google's sign-in page did not answer `Runtime.evaluate` within
the existing browser operation budget. This is an unclassified harness/runtime
failure, not evidence of a product recovery defect. It remains unresolved by
this repair. Issue [925](https://github.com/crvouga/gamezilla/issues/925) remains
open for the wider Nightly failures.
