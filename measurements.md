# Pong score transition and sequential timing

The original 812 ms long task occurred during measured play. The frame record showed 824 ms total and 801 ms in a frame callback. That run lacks a CPU trace, so the cause of that exact interval remains unknown.

## Timing protocol

Chromium Storybook, one worker, recording enabled. The live fixture steps the simulation and receives 60 paddle inputs per run, three runs per viewport. Fixed-state input cases sample 37 inputs each. The 390×844 and 844×390 phone viewports and 768-wide tablet input case use 4× CPU throttling. Desktop runs at 1440×900 without throttling. The unchanged p95 limits for input to paddle mutation and frame interval are 50.1 ms throttled and 33.4 ms desktop. No task may reach 100 ms, and the drawing must retain its SVG nodes. These are local browser timings. They exclude hardware touch delay, scanout and network latency.

- [First grouped pass](group.csv) includes the 137 ms task in portrait run two. The initial rotation assertion also failed because the score used a fixed pixel size. The corrected test directly changes both the score text and its rendered font size, checks the new bounds and verifies fit after rotation and a height reduction.
- [Verification](verification.csv) repeats the group without the extra CPU profiler. Zero in longestTask means no long-task entry was recorded.
- [Renderer traces](renderer.csv) summarize two serial 13-case runs with DevTools timeline, toplevel, V8 sampling and User Timing enabled. Initial is the previous court, final includes the self-fitting shortcut and phase marks. The first traced run passed 13/13. The second passed 9/13, with long tasks in portrait run one and landscape runs one and two, and a desktop frame p95 miss in run one. Extra profiling, CPU emulation and variable host load affect these measurements.
- [Score and serve](transitions.csv) shows renderer tasks containing a status mutation on the live court. Countdown marks a point and playing marks the following serve. The final trace includes these marks only. Times are milliseconds from the start of the sampling window or durations in milliseconds.

## Attribution

The trace summary separates the largest main-thread task starting before, inside and after the sampling window. SlowFrame is the longest animation callback. Wall is elapsed time and Thread is Chromium thread CPU time for that same event. Differences include throttling and scheduling, which the traces cannot individually attribute. Sizing counts callbacks in the resize observer module, story counts the fixture callbacks, and layout and style count browser events. Totals can overlap. Post-sampling work reached 1.39 seconds in the initial trace and is excluded from game budgets.

An earlier 83.57 ms animation callback used 80.69 ms of thread CPU. The story step took 1.46 ms, reactive updates 37.92 ms and the observer 43.39 ms. An intermediate experiment filtering attribute changes still produced a 543.61 ms task with 184.45 ms CPU. The observer alone took 201.01 ms elapsed and 121.51 ms CPU. That experiment was discarded.

The stage now checks the existing self-fitting marker before reading computed style. Across three rallies at each size, average CPU time in sizing callbacks fell from 590 to 30 ms in portrait, 473 to 45 ms in landscape and 80 to 5 ms on desktop. These are cumulative per rally. The observer still runs. Unmarked boards still undergo measurement.

The heaviest final landscape point took 145.64 ms with 127.62 ms thread CPU, including 0.03 ms in sizing. Portrait run one took 144.45 ms with 127.86 ms CPU. Its animation callback included 69.21 ms in the reactive runtime, followed by 56.22 ms of browser layout rooted at the document. The sizing callback took 0.03 ms. These transitions still involve real rendering work. The traces establish a reduction in forced measurement but do not establish that every future score transition will meet budget.

## Verification result

All 53 cases passed sequentially in 2.4 minutes, including all 13 timing cases. The maximum case p95 was 18.7 ms for input to paddle and 33.3 ms for frame interval. The longest task was 92 ms in landscape run two. No drawing nodes changed. A single passing run does not rule out intermittent spikes under heavier load.
