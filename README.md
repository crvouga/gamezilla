## Direct tile movement and board navigation · d7458878e9

[Four-player touch video, 390 × 844](https://raw.githubusercontent.com/crvouga/gamezilla/28f469a02916d5d62eb60a803da697721275d2d1/direct-four.mp4) · [Two-player mouse video, 1280 × 900](https://raw.githubusercontent.com/crvouga/gamezilla/28f469a02916d5d62eb60a803da697721275d2d1/direct-two.mp4) · [Relay and scoring evidence](https://github.com/crvouga/gamezilla/pull/2196#issuecomment-7645526761)

<img src="https://raw.githubusercontent.com/crvouga/gamezilla/28f469a02916d5d62eb60a803da697721275d2d1/direct-four.gif" width="286" alt="Touch recording of rack reorder, tile movement, pinch, pan and a ten-point word"> <img src="https://raw.githubusercontent.com/crvouga/gamezilla/28f469a02916d5d62eb60a803da697721275d2d1/direct-four.png" width="286" alt="Four-player phone board showing CAT and the three return slots">

![Desktop tentative word and rack](https://raw.githubusercontent.com/crvouga/gamezilla/28f469a02916d5d62eb60a803da697721275d2d1/direct-two.png)

[After submission on mobile](https://raw.githubusercontent.com/crvouga/gamezilla/28f469a02916d5d62eb60a803da697721275d2d1/direct-done-four.png) · [After submission on desktop](https://raw.githubusercontent.com/crvouga/gamezilla/28f469a02916d5d62eb60a803da697721275d2d1/direct-done-two.png)

Drag a tile from the rack to a square, move it again, or drop it back on the rack. Tap a tile and a destination to play without dragging. Tap a draft tile or its marked rack slot to take it back. Assigned blanks keep their letter across moves. Joining a drag with a second finger cancels the move before pinch and pan. Tap your player to toggle focus, or use the coordinates, wheel, pinch and board map. The keyboard supports arrows, Enter, Escape, + and 0. Browser keyboard zoom shortcuts remain available.

**Controls retained** — Play word confirms a scored turn. More contains whole-rack recall and shuffle, edit history, exchange and pass. Blank assignment needs a letter choice. Relay checks, history, retries and navigation manage the challenge. Session controls handle history, draw and resignation. The corner map and desktop overview provide single-pointer access to distant squares. No external zoom or single-tile placement buttons remain.

**Validation** — Two-player mouse and four-player Chromium touch emulation both submitted CAT for 10. Three-player keyboard play with reduced motion did the same. Checked drag cancellation, a second contact during a draft move, no placement on pan, map focus on c3, 44 px mobile precision squares and 48 px rack targets. Fixed a three-pixel header mismatch exposed by the four-player story. The relay scored 22/21 on both viewports including undo. Package tests, focused harness tests, typechecks, lint, preflight, cache hygiene and 122 CI contract tests passed locally.

**Timing** — During the recorded runs, p95 pointermove-to-next-animation-frame was 20.8 ms on touch (153 samples) and 29.5 ms on desktop (149). Frame intervals were 16.8 and 33.3 ms at p95, with worst gaps of 167 and 333 ms respectively. These are development Storybook runs on a busy shared host, including turn settlement and recording. Long tasks remain. This measures scheduling, not hardware input-to-display latency. Physical devices and screen-reader speech were not verified.
