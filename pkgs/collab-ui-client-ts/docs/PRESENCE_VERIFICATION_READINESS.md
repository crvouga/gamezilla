# Presence verification readiness

This addendum follows [the readiness standard](../../../docs/SELF_SERVICE_READINESS.md).
Concurrency exception: simultaneous tasks share the readiness matrix, so this
change records its evidence here instead of editing that file.

## Contract

PresenceStrip and PresenceRosterList paint the CSS color the caller supplies.
The space roster resolves its existing participant color to `.css` before
passing it to the display component. Assignment, fallback, roster ordering,
identity and mutation behavior stay the same. Their demonstration story uses
design-token colors rather than importing the collaboration assignment model.

The narrower string contract removes the collaboration model dependency from
the display package. The existing cache-hygiene test checks the resulting
workspace graph without accepting a new hub or increasing a limit.

## Verification

Hosted diagnostic run `46430764187` stopped before browsers in cache-hygiene
and translation-input tests. Its failure is evidence about verification
prerequisites, not a failed player journey. This repair also puts the practice
tour's translation source in sorted order and includes it in the translation
gate's cache inputs. Both defects have registered regressions.

Scoped local static checks, tooling unit tests and hosted Storybook results
are recorded in the pull request. The stories `product-presence--connected`
and `screens-spaces-members--populated` exercise the production composition.
The menu and settings checks are rerun with these stories on a hosted runner.

## Limits

No new loading, failure, save, permission, retry or recovery flow is introduced.
This repair does not prove live reconnection or account deletion. The earlier
Word Tiles Google sign-in browser timeout remains unclassified; wider Nightly
failures remain tracked in issue #925.
