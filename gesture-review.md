## Direct interaction review

**Tap either numbered end to clear its pipe. Drag to redraw.** The whole tile is the target. Once a drag travels more than eight CSS pixels it can no longer clear by tap, even if it ends in the starting cell. A second contact discards the preview. Hold still for 600 ms and release to toggle zoom without changing a pipe.

### Phone · 390 × 844

[Touch replay MP4](https://raw.githubusercontent.com/crvouga/gamezilla/ae39a7238c8e382452cfe54d3f94b98e902febac/pinch.mp4) · [Initial board](https://raw.githubusercontent.com/crvouga/gamezilla/ae39a7238c8e382452cfe54d3f94b98e902febac/gesture-start.png) · [After pinch](https://raw.githubusercontent.com/crvouga/gamezilla/ae39a7238c8e382452cfe54d3f94b98e902febac/gesture-pinch.png)

<img width="340" alt="Tap to clear, retrace, reverse, pinch across a second trace and pan" src="https://raw.githubusercontent.com/crvouga/gamezilla/ae39a7238c8e382452cfe54d3f94b98e902febac/pinch.gif">

The circles show synthetic touch contacts dispatched to the rendered player. The trace on 1 reverses, connects, then a second finger interrupts the next edit. All three saved pipes survived pinch, pan and return to fit.

### Desktop · 1120 × 800

[Mouse and wheel MP4](https://raw.githubusercontent.com/crvouga/gamezilla/ae39a7238c8e382452cfe54d3f94b98e902febac/deskplay.mp4) · [After clicking 1](https://raw.githubusercontent.com/crvouga/gamezilla/ae39a7238c8e382452cfe54d3f94b98e902febac/cleared.png) · [Magnified board](https://raw.githubusercontent.com/crvouga/gamezilla/ae39a7238c8e382452cfe54d3f94b98e902febac/wheel.png)

<img width="432" alt="Clear at the far end, reconnect in two drags, zoom, pan and fit" src="https://raw.githubusercontent.com/crvouga/gamezilla/ae39a7238c8e382452cfe54d3f94b98e902febac/deskplay.gif">

Browser mouse gestures clear and reconnect 1. Synthetic wheel events zoom at the pointer and pan. Press 0 to fit. Vertical scrolling zooms when the board has focus. Ctrl-wheel works over the board. Browser keyboard zoom shortcuts remain available.

### Builder · 1180 × 840

[Editor MP4](https://raw.githubusercontent.com/crvouga/gamezilla/ae39a7238c8e382452cfe54d3f94b98e902febac/builderdrag.mp4) · [Before moving](https://raw.githubusercontent.com/crvouga/gamezilla/ae39a7238c8e382452cfe54d3f94b98e902febac/direct-editor.png) · [After moving](https://raw.githubusercontent.com/crvouga/gamezilla/ae39a7238c8e382452cfe54d3f94b98e902febac/direct-moved.png)

<img width="730" alt="Drag a 1, select a 2 and tap its destination" src="https://raw.githubusercontent.com/crvouga/gamezilla/ae39a7238c8e382452cfe54d3f94b98e902febac/builderdrag.gif">

Removed the pair picker, first/second endpoint switch, auto-placing Add pair button and Remove pair button. Drag the number, or select it and activate a destination. New pair takes two free tiles. Erase targets a number and asks for confirmation. Selection uses a visible outline, aria-current and a spoken coordinate. Escape cancels a pending pointer edit. Space or Enter activates a focused tile, arrows navigate and Delete clears a pipe during play.

**Controls retained.** Shape, dimensions, tool choice, label, color and confirmed bulk clear apply to the document, change editing intent or specify metadata. Shared history, playtest, save and publication remain in the shell. The board shows Fit only when magnified to give a visible single-click recovery action. Lessons and playtests use the same player. A read-only follower can inspect the board. Catalog thumbnails stay passive. Numberlink has no avatar to focus.

### Verification

- The shard 2 lobby assertion passed on main 5327e43eb2 and failed on 03a3330afc with `1122NumberlinkSolo`. The four decorative SVG digits now use vector paths. All 12 space-home tests pass with the original assertion. The art regression checks vector labels and empty decorative text along with shared palette and geometry.
- 52 Numberlink harness, 43 board UI, 31 focused UI and 12 space-home tests passed. Five changed packages passed lint and typechecks. Coverage includes invalid drops, sparse releases, touch cancellation, hit targets, hex bridge reversals, portals, wheel interruptions, magnified editing and read-only inspection.
- Local production fixture, Chromium at 390 × 844. After five warmups, 120 alternating moves through Grand junction’s center bridge took **2.7 ms median, 6.8 ms p95, 9.9 ms max** from event dispatch through a microtask and forced SVG layout. Frame intervals were 16.7 ms median and 16.8 ms p95. One reached 33.3 ms. Every forward sweep reached the expected width. Cancel restored the empty board.
- All twelve repository-hosted media files matched the originals byte for byte. Captures use the player and builder in an isolated provider fixture. Physical touch hardware, a screen reader and live two-device play remain unverified. Separate runtime assertions for a completed match and Word Tiles bots also failed on main. The local Storybook manifest checks lacked generated components.json on both trees.
