# Sokoban board readiness evidence

This is the Sokoban-owned evidence supplement for the coordinator's
[readiness matrix](../../docs/SELF_SERVICE_READINESS.md). Product behavior
remains in [the Sokoban specs](../../specs/sokoban/).

| Surface | Change | Automated evidence | Remaining limitation |
| --- | --- | --- | --- |
| Pack attempt layout | The maximum board shares the available height with its view switch and steering pad. On narrow screens history and the completion action each keep their row. | Hosted desktop maximum-board, 320px solve-and-recover and tablet centering scenarios. The 390px slowed-CPU journey times 20 alternating pushes and pointer undos. | Shared Nightly browser confirmation pending |
| Maximum board | An optional close view follows the worker with full-board tap coordinates; the overview preserves progress | `sokoban-input.contract.test.tsx` (`sokoban-maximum-board-pieces-too-small`); hosted maximum-board suite, including 320px capture and target-size assertions | CPU emulation does not establish physical-device performance |
| Board replacement | Replacing a large board in close view with a smaller board restores every square and the overview label | Same contract file (`sokoban-close-view-sticks-on-smaller-board`): 20×20 to 7×6, 42 visible squares | Scoped DOM regression passed; hosted diagnostic run 42460142693 at `e77f990e5` succeeded |
| Move and push counter | Each count stays with its label; phones keep the counts on two lines so a longer number never re-wraps and moves the pad | Same contract file (`sokoban-counts-split-on-narrow-phone`); hosted 320px solve journey (`sokoban-narrow-feedback-moves-controls`) asserts pad and Undo positions | Hosted 320px run for this revision pending |
| Feedback placement | A control-height region keeps the two-line hint and shorter solved message from shifting the pad at 320px (`sokoban-solved-caption-height-shifts-pad`). Blocked, saving and queue feedback replace the hint beside the pad (capped to the pad's height); solving offers one "More puzzles" action there instead of a card over the board | Contract file (`sokoban-feedback-moves-controls`, `sokoban-solved-card-hides-board`); hosted solve journey asserts pad and Undo positions at 320, 390, 768 and 1440 | Round-4 reviewers scored the earlier overlay version; this revision is not yet reviewed |
| Close view | The caption counts crates and open goals out of view | Contract file (`sokoban-close-view-hides-crates-silently`) | No mini-map |
| Movement while saving | A fifth queued direction explicitly says it was not added; existing four-direction queue order is preserved | `libs/sokoban-harness-ts/tests/sokoban-input.contract.test.tsx` (`sokoban-save-queue-silently-drops-fifth-direction`); hosted queue video | Fixture covers disabled input, not live save acknowledgement or network recovery |
| Keyboard steering | The focused board stays the same board, with focus, after each saved move, so arrow keys or W A S D keep steering | `libs/sokoban-harness-ts/tests/sokoban-board-keeps-focus.test.ts` (`puzzle-board-loses-focus-after-saved-move`): two saved moves on the shared attempt screen over real SQLite and sync | The board is not focused on arrival: a person tabs to it or clicks it first |
| Wide touch input | Named 44px direction controls remain available at wide widths | Same contract file (`sokoban-wide-touch-screen-hides-steering`) | Physical device responsiveness is not established by DOM checks |
| Inspecting the board | Pinch or hold to zoom. While magnified, drag or scroll to pan, or press Shift with an arrow. Hold again, Escape or 0 restores fit. Interrupted navigation drops its pending step. | Sokoban board gesture contracts and hosted touch and trackpad journeys | Chromium touch and trackpad input are emulated |
| Warehouse finish | Raised masonry, beveled cargo and a matching slate loading-bay icon preserve the existing input and recovery surfaces | Existing input, focus and tile-stability contracts; responsive Sokoban and GameTile stories | Hosted evidence for this finish is pending on the change PR |
| Warehouse pieces | The worker wears a hard hat, a loose crate has a diagonal brace, and a delivered crate bears a check. Corner marks identify a loading bay even under the worker. | Production fresh, in-progress, and solved board states, plus the hosted push-and-undo journey | Hosted capture and timing results are tracked on the change PR |
| Board movement | Visible terrain and offscreen goal counts stay stable as the worker walks. Occupied squares update their accessible descriptions. | `pkgs/ui-root-harness-ts/tests/sokoban-tile-stability.test.tsx` (`sokoban-moving-worker-replaces-every-tile`), the [320 px and desktop walking regressions](../sokoban-harness-ts/tests/sokoban-walking-work.test.tsx), and hosted frame and long-task measurements | Keydown to next frame after DOM update excludes display presentation and persistence |
| Swipe boundary | The board captures the active pointer until release and ignores unrelated releases | Same contract file (`sokoban-board-loses-outside-pointer-release`); hosted outside-release and touch-cancellation recordings | Chromium automation does not cover physical devices |
| Static preview | Preview stays outside the tab order and permits native directional scrolling | Same contract file (`sokoban-static-preview-captures-navigation`); hosted `sokoban-input/integration.checks.ts` tab-order and touch-action assertions | Native scrolling assertion covers CSS policy, not physical touch scrolling |

Existing solved, unreadable, history and editor recovery contracts remain
covered by the Sokoban harness. Serial Sokoban tests passed; no manual
correctness testing was used. This document does not claim passing full
verification or live persistence evidence. Current revision, actual hosted
results, independent ratings and captured artifacts belong to
PR #287 in this repository. The hosted evidence above is from run
42438640169 at `d4c374eeffa63ed13f3fec3ac895c6131186ae3e` (102 authoring
and 102 comparison checks passed). It does not cover the later board-replacement
fix. The matched media round (PR #287, comment 6718764784) contains uploaded
screenshots, videos and measurement limits; independent review reports remain
pending. Zero axe violations does not mean all checks completed: retained
reports include incomplete contrast checks that require additional evidence.
