# Recovery readiness: unconfirmed courts

This addendum applies to the [space connection readiness row](../../docs/SELF_SERVICE_READINESS.md).
The shared matrix stays unchanged under the task's explicit concurrency exception.

Revalidated against main `85fa94e25f` on 2026-11-30. The admission reader still
treats only a gateway 403 as refusal. Admission alone does not prove the room
answers. The documented admitted-but-silent limitation remains open.

## Confirmed defect and correction

A running court at epoch `race:1`, revision 1 is followed by lost room
synchronization. A running revision 2 then arrives before synchronization
returns. Previously that signal restored controls: white input `7` was accepted.
The presentation now discards signals until its room is ready.

The last painted court remains visible, paused and stale. Controls resume after
synchronization and a confirmed court. No stored game, score or input queue is
deleted. Existing reconnect and snapshot requests remain the recovery path.
No new error message or person-facing action is introduced.

## Automated evidence

- `tests/simulation-unsynced-signals.test.ts` fails on the old subscriber with
  the literal input above. Its property varies revision and paused state.
  It checks retained presentation, refused controls, resumed controls and cleanup.
- The game-session client type, lint and test tasks pass after the fix.
- The shared game-session type, lint and test tasks pass. The steering contract
  now also closes the controlling phone's transport, confirms the other device
  can steer, reconnects the phone, refuses its input until it explicitly claims
  control, and confirms that claim works.
- The shared suite retains its repeated completion/rematch timer contract.
  The [implementation notes](../games-shared-ts/docs/REALTIME_IMPLEMENTATION.md#natural-matched-pong-journey)
  already describe a natural matched Pong journey. This change does not add a
  new verdict for that journey.

These are virtual-time contracts, not hosted Durable Object, real socket or
browser-process interruption evidence. The observability command found no
recent local activity, and the feedback list returned no reports. Historical
pending checks in the implementation notes are not confirmed defects.
