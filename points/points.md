# Repeated point and serve transitions

## Method

Both builds use the same production Storybook and Chromium configuration. One worker loaded fresh contexts and alternated the two static builds between runs. At each viewport we played three pairs of rallies, reversing the order for the middle pair and inverting the starting build in landscape. Each rally uses the same 60 inputs and the local fixed-step simulation. The 390×844 and 844×390 mobile viewports use 4× CPU emulation. The 1440×900 desktop uses native CPU speed. Video and DevTools tracing were enabled on both builds.

- [Before](pair-base.csv) is the full court with the self-fitting shortcut at 09875dd113.
- [After](pair-revised.csv) adds stable score, status and instruction nodes, memoized score and countdown signals, and a separate CSS containment boundary for the feedback overlay.
- [Rally timings](rallies.csv) include p95 input-to-paddle mutation, p95 frame interval and the largest PerformanceObserver long task. Zero means no long task was reported. The existing limits remain 50.1 ms throttled and 33.4 ms desktop for both p95 values, no long task at or above 100 ms, and no SVG drawing node churn.
- [Initial baseline](base.csv) and [intermediate experiment](revised.csv) ran in two separate batches. The first batch passed 9/9. The intermediate version still removed the text of the live instruction. Its group passed 8/9 with a 100 ms landscape task. Host load rose between batches, and another build overlapped the latter part of the second batch. The paired comparison uses the final version and neither build ran during its timed cases.

The same temporary observer on both builds recorded a User Timing mark when the court entered countdown and another on return to play. Each row identifies the renderer main-thread task containing that mark. The comparison below uses the first point and following serve in each rally. Additional points in slower runs are retained as separate rows. Durations are in milliseconds and elapsed is time since sampling began.

Task includes all renderer work in the task. Wall is elapsed time and CPU is trace thread duration. Layout and style are Chromium Layout and UpdateLayoutTree events. Animation is the animation callback. Reactive is the callback in the component runtime bundle, a proxy for reactive work that also includes other runtime work. Step and resize are the story and sizing observer callbacks. Timings may overlap. Dirty objects is the sum reported by layout events. A document root means layout reached the document, not that every element was recomputed. The profiler and CPU emulation affect costs, and other workloads can affect both elapsed and CPU time. This is not a physical device or a network test.

## Matched runs
Medians for the first point and following serve in each run. All times are milliseconds. Each mobile row pools three portrait and three landscape runs. Desktop rows contain three runs per build.

| View | Transition | Build | Task elapsed | Task CPU | Reactive CPU | Layout CPU | Dirty objects | Maximum elapsed |
|---|---|---|---:|---:|---:|---:|---:|---:|
| Mobile | Point | base | 98.6 | 92.3 | 30.3 | 45.5 | 47.0 | 135.4 |
| Mobile | Point | revised | 86.9 | 84.7 | 29.0 | 34.9 | 42.0 | 134.6 |
| Mobile | Serve | base | 67.7 | 62.6 | 16.9 | 27.4 | 29.5 | 80.6 |
| Mobile | Serve | revised | 61.3 | 60.1 | 14.8 | 23.7 | 28.0 | 109.7 |
| Desktop | Point | base | 18.2 | 13.1 | 4.9 | 5.0 | 40.0 | 21.1 |
| Desktop | Point | revised | 16.6 | 10.6 | 3.7 | 4.9 | 40.0 | 21.4 |
| Desktop | Serve | base | 9.8 | 9.7 | 2.2 | 4.1 | 28.0 | 10.5 |
| Desktop | Serve | revised | 13.0 | 12.7 | 2.9 | 5.0 | 29.0 | 14.1 |

The median improvement comes mainly from landscape. The median mobile layout CPU at scoring fell from 45.5 to 34.9 ms. Landscape point elapsed fell from 94.4 to 71.4 ms and the following serve from 67.9 to 53.9 ms. Portrait point elapsed rose from 102.8 to 106.8 ms and the following serve from 67.4 to 78.3 ms, despite a reduction in median point layout CPU from 54.9 to 37.6 ms. Desktop points improved slightly but desktop serve elapsed increased from 9.8 to 13.0 ms.

Six of nine baseline rallies and seven of nine revised rallies passed all budgets under extra tracing. Both missed the 100 ms long-task limit twice in portrait. The baseline also missed once in landscape. All revised p95 input and frame intervals stayed within their original limits. No drawing nodes were added or removed.

The largest revised point task took 134.6 ms elapsed and 104.2 ms thread CPU. Of that CPU time, 43.7 ms ran in the reactive runtime and 37.6 ms in layout. The same rally had a 109.7 ms serve with 83.0 ms CPU. A separate 106.8 ms point spent 60.8 ms CPU in layout. The traces still show document-root layout. In addition to court feedback, the score changes in the host player strip, the portrait score and spoken text. CSS containment in the court does not isolate those adjacent regions. None of these measurements proves the cause of the historical 812 ms outlier.

These are small samples on a shared machine. The two mobile orientations differ, and the worst observed task did not meaningfully improve. The changes reduce repeated score and instruction work and narrow the layout affected by feedback. They do not guarantee the absence of long tasks.

## Standard validation

The full 56-case sequential Pong group passed in 2.6 minutes without the additional paired-run profiler. The 13 timing cases in the verification rows had a maximum case p95 of 18.3 ms for input to paddle mutation and 33.3 ms for frame interval, with a longest task of 51 ms and no SVG child churn. Three real browser checks compare exact board bounds before the first point, during countdown and after serve at each viewport. They all passed. This run used the same code as the revised paired build, before merging an unrelated Light Cycles change. It ran under lighter host load than the paired experiment.

Package tests cover successive point/serve cycles, stable score and status nodes and exposure of the live instruction to assistive technology. The touch and desktop gesture checks also exercised dragging across the ball, tapping to serve, Spin, release and spectator behavior. No rules, controls, timing limits or shared fitting behavior changed in this follow-up.
