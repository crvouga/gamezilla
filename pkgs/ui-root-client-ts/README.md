# @pkgs/ui-root-client-ts

The design system: every component, type role, surface and color the product
paints. Screens compose it and arrange it; they never paint around it.

## Browser agents

The browser entry points register ui-sdk’s `snapshot`, `query`, and `act`
tools with WebMCP before rendering. Agents use a control’s accessible name or
the ref from a snapshot. A marked confirmation leaves the final action to the
person in the app. Game moves and editor changes go through the same callbacks
as keyboard and pointer input.

Modals fit their content up to the viewport cap. Tabbed surfaces such as Space settings opt into `height="stable"` to keep their frame in place across tab changes. Long content scrolls inside the viewport-capped frame.

## The look of the game table

The look is a premium game table: dark, tactile and playful. The chrome is
violet soft plastic and felt over a deep violet canvas (`bg`), in three
stepped plastics (`surface-1` panels, `surface-2` keys and highlights,
`surface-3` dialogs) and an inset `well` for counters, fields and tracks.
One light sits at the upper left: plastic is lit along its crown, casts a
contact shadow, and wells hold shadow under their upper lip. A key is a
vertical gradient face resting on a lip of its own darker color; it lifts a
hair under a pointer and presses 3px onto the lip. Violet marks the one main
action, selection and focus (`primary-glow` rings); amber marks rewards,
joining and claiming; coral, mint and sky carry danger, success and
information, always beside a word or icon. Fredoka headlines the table;
Nunito Sans carries copy, labels and numbers (tabular figures). Fluent
artwork identifies people, destinations and modes. The board is the
colorful hero, and each game has its own material.

The shell's bars float over the table in its own violet plastic, 58px tall
with an 18px radius, inset from the window's edges and never full-bleed (on
a phone a space's bars float one 4px step from the edges and around their
44px keys, so the stage keeps the room):
the panel finish (`--ui-finish-surface`) on a deeper floating shadow
(`--ui-elev-bar`). `BarSurface` is the only way to draw one, and text, icons
and focus keep the app's roles on it. A space's bar is the lighter raised
plastic washed with the space's accent (`--ui-finish-bar-accent`, from
`data-accent` / `--ui-accent`). Its tools are the
secondary plastic keys, with End or Leave as the coral outline key, as
Resign is in a game. The live pill sits in the dark `well`.

Game-prefixed color tokens and `--ui-finish-<game>-*` finishes belong only to
playing surfaces. Component-local variables scope them to the board, leaving
the surrounding chrome on the shared plastic. Chess is cream maple and
walnut in an inset well with weighted pieces that lift on drag and settle on
the spring; Sokoban is a slate floor lit from the upper left with raised
masonry, amber beveled crates and dashed mint goals; Battleship is a navy sea
chart with glossy red hit and white miss pegs; Connect Four uses a cobalt
frame and red/gold discs; Quoridor uses sand and timber; Hearts uses green
felt and paper cards; Word Tiles uses a garden-green tray with cream letters
and labeled bonus squares; Numberlink uses plum slate; Pong uses a violet
court; Light Cycles uses a dark cyan arena with patterned bright trails.

Values live in `pkgs/ui-root-shared-ts/src/design-tokens.json`. CSS
variables, TypeScript token names and a resolved `tokens.json` are generated
from it (`bun run tokens:generate`). Colors come in two tiers: primitives
(`bg`, `surface1`…`surface3`, `well`, the `primary` ramp and its `lip`,
`amber`, `coral`, `mint`, `sky`, `edgeLight`…) and roles that alias them
(`background`, `surface`, `tintActive`, `destructive`…). A role that aliases
a primitive is emitted as `var(--ui-color-<primitive>)`, and a wash as
`color-mix()` of its primitive (`$extensions` `ui.alpha`), so a
retheme edits primitives alone, in the JSON or by overriding the variables at
run time. The light theme (`colorLight` in `design-tokens.json`) is a second
primitive set over the same roles, switched through `[data-theme="light"]` and
`@media (prefers-color-scheme: light)` in `tokens.css` and `document-palette.ts`.
Theme state, persistence (through ambient `KvProvider`), pre-paint boot
(`documentThemeBootScript()`), and user-facing controls (`ThemePreferenceRow`,
`useThemeMenuAction`, `ThemeCommands` in `@pkgs/ui-root-client-ts/theme-controls`)
live exclusively in the design system; product packages never inspect
`data-theme`, `prefers-color-scheme`, or the preference key
(`design-boundary.test.ts`). The SwiftUI opening screen and the web
opening shell use the same dark and light palettes as the game. The canvas, raised surfaces,
inset wells and controls each have a static finish. Game boards and artwork
own their paint. `palette-contrast.test.ts` holds every
text/fill pair to WCAG AA (3:1 for large text, meaningful borders, focus
rings, icons and seat colors) in both dark and light schemes and keeps the seat colors apart in lightness.

| Scale | Steps |
| --- | --- |
| Type | scale 12 / 14 / 16 / 18 / 20 / 24 / 28 / 32 / 40; eight styles: `display-xl` 40/48, `display` 28/36, `title` 18/24 (Fredoka 600), `stat` 20/28 (numbers), `body` 16/24, `body-strong` 16/24, `caption` 14/20, `label` 12/16 (Nunito Sans) |
| Face | Fredoka 600 for display, titles and key labels (18px and up, plus the 16px key label); Nunito Sans 400 / 600 / 700 for copy, labels and numbers, whose figures are tabular (Fredoka's are not). Self-hosted variable fonts, weight axis only, `font-display: swap`; the product preloads the Latin Fredoka file |
| Space | the 4px grid only: `none xs sm md lg xl 2xl 3xl` = 0 4 8 12 16 24 32 48; phone gutter 16 |
| Radius | 10 (`sm`) wells and board insets, 12 (`control`) keys and fields, 16 (`card`, `sheet`) cards, panels and dialogs, 999 (`full`) pills, badges, switches, avatars |
| Control height | 32 / 44 / 52; every control keeps a 44px hit area |
| Depth | Composite elevations: `--ui-elev-card`, `--ui-elev-button` / `-button-pressed` (the lip reads `--ui-lip`, set per key; an element setting it carries `data-face` or `data-lip`), `--ui-elev-inset`, `-piece`, `-bevel`, `-bar`, `-overlay`; `--ui-drop-piece` / `-lifted` for drawn silhouettes |
| Ring | `--ui-ring-hairline` 1, `edge` 2, `focus` 3, `band` 4: the only widths of an outline drawn as a `box-shadow` layer |
| Feedback | `--ui-motion-lift` (hover, a key rises 1px), `-press` (a key sinks 3px), `-raise` (a tile or card rises 4px), `-nudge` (a pill presses to 97%): the only transforms a surface takes under a pointer |
| Motion | `fast` 120ms feedback, `normal` 250ms state, `slow` 320ms surfaces; keys, switch knobs, selected segments and settling pieces overshoot on `spring` `cubic-bezier(.34, 1.56, .64, 1)`; a surface leaving reverses its entrance on the exit curve; `celebrate` 900ms only for a game event; transform and opacity only; off under reduced motion |
| Breakpoints | sm 640, md 768, lg 1024, xl 1280 |

### The physical model

One world, one light. Everything is molded stylized plastic and felt on a
table lit from the upper left: lit edges sit on the upper left of what they
light, cast shadows fall down and to the right, a recess holds its shadow
under its upper lip and a bevel gathers shade on its lower right. The
reference is the Fluent Emoji 3D artwork: soft, glossy, playful, never
photographic. A surface is exactly one of these roles, and
[`shadows.ts`](../ui-root-shared-ts/src/shadows.ts) is the only
place that says which finish and elevation belong to which role.

| Role | Finish | Elevation | It is |
| --- | --- | --- | --- |
| `base` | `canvas` | none | the table every surface rests on |
| `raised` | `surface`, `bar-accent` | `card`, `bar` | panels, cards, lists and bars standing proud of the table |
| `recessed` | `slot` | `inset` | fields, tracks, counters and sockets pressed into the plastic |
| `interactive` | `raised`, `action-*` | `button` | a key on its lip; it lifts a hair under a pointer |
| `pressed` | as `interactive`, or `slot` | `button-pressed` | a key pushed onto its lip, or a choice that stays down |
| `floating` | `raised`, `surface`, `bar-accent` | `overlay`, `bar` | sheets, menus, toasts and floating bars on a deep cast |
| `piece` | `piece`, `avatar`, `gloss`, `raised`, `action-*` | `piece`, `card` | counters, knobs, avatars, solid tags, key caps and board frames |

Board materials (`--ui-finish-<game>-*`) belong to the board that owns them
and may sit on any elevation; `bevel` is the block elevation for game
pieces. A flat fill is only a tinted wash printed on a surface (a subtle tag,
a status tint), never a rounded plate. Lettering never sits under the
`piece` crown gloss: text-bearing fills use the `action-*` or `raised`
finishes, which `palette-contrast.test.ts` holds to AA.

Flattening or restyling the world is an edit to the finish and elevation
recipes in `design-tokens.json` and `document-palette.ts`; no screen and no
component changes. `design-materials.ts` (run by every UI package's `lint`)
rejects what would break the model: a finish on the wrong role's elevation, a
rounded plate with no finish or elevation, a ring at a literal width, scripted
`box-shadow` / `filter` / `background`, `text-shadow` and `backdrop-filter`.
`surface-roles.test.ts` holds the lighting (nothing is cast toward the light;
lit edges face it; the farther a surface stands from the table the longer its
cast) and fails on a finish or elevation that no role owns. The
**Foundations/ThemeTokens** story draws one sample of every role.

### Swapping the aesthetic

The look is a theme: a set of custom properties, and only those, decide it.
The contract is `materialVariables()` in `document-palette.ts`: every
`--ui-finish-*`, `--ui-elev-*`, `--ui-drop-*`, the physical feedback of a
pressed or hovered surface (`--ui-motion-lift`, `-press`, `-raise`, `-nudge`)
and the lighting a drawing takes (`--ui-lighting-crown`, `-shade`). Stylesheets
read them and never write a shadow, gradient or lift of their own; a drawn
gradient is an `SvgFinish`, which departs from its tone by the lighting.

A screen says what a thing is: `Surface kind="canvas | panel | well | frame |
mark"`, `Pressable shape="control | card | chip | round"`, `Pane card`, and
`kind="canvas | panel | well"` on a `Toolbar`, `Pane` or `ScrollView`. It
never says a radius, border or fill (`design-composition.ts` rejects `radius`,
`border` and a fill `tone` on `Surface`, `Toolbar`, `Pane`, `ScrollView` and
`VirtualList` in product packages, and a product
package owns no image, font or stylesheet beyond viewport layout).

`theme-substitution.test.tsx` proves it with a test-only flat theme that
answers the same contract with `none` (a recessed field keeps a hairline edge).
Over every stylesheet of the design system and each game board, with the flat
variables resolved, no surface casts a shadow, no finish paints a gradient and
nothing moves under a pointer; and every fixture of the design system renders
the same structure under both themes, so no component branches on the
aesthetic. `flat-theme.ts` and `css-resolution.ts` are the whole mechanism; a
real second theme is another map of the same names.

Sizes are named steps, never pixels. An icon is `size="xs | sm | md | lg | xl |
2xl | 3xl"` with a `tone` and `bold`; an `Avatar` is `xs | sm | md | lg | xl |
2xl`; a `StatusDot` is `xs | sm | md | lg`; an `IconButton` is `xs | sm | md |
lg`; a `Spinner` is `sm | md | lg`; an `OverflowMenuButton` is `width="sm
| md | lg"`. The types refuse a number, and `iconPixels` / `avatarPixels` /
`iconButtonPixels` / `statusDotPixels` exist for the design
system's own computed sizes (a product package may not import them). Outside the
design system, `design-boundary.test.ts` refuses a raw color, font face or
shadow in any package; each standalone surface (the fatal-error overlay,
operator reports, brand marks) is a named entry with its reason.

The same proof runs in a real browser over every story: `verifyStoryScenario`
applies the flat contract to the page (`tests/storybook/flat-theme-check.ts`,
values from `flat-values.ts`, shared with the DOM test) and fails a story in
which anything still casts a shadow or drops one.

The chess board's colors are palette tokens too: `defaultBoardTheme()` holds
`var(--ui-color-*)` references, so a palette override repaints it. The
`theme` option its spec defines stays a caller's choice of colors, like a
player's color, and only that choice is literal.

### Illustrations and controls

Choose a shared [Fluent Emoji 3D illustration](src/illustration/index.tsx) for
an app destination, game mode, achievement or meaningful empty state. Each
individual game uses its registered [GameTile](src/game-tile/index.tsx), a
miniature of its own board rendered in its playing colors. Pair illustrated
choices with visible text. The default artwork is 32 px and decorative. Use
Handshake for human opponents, Robot for bots and Sports Medal for
tournaments. Board positions, player clocks and move records keep the space
they need for play.

To add artwork, use the 3D PNG of the matching subject from the immutable
[Microsoft source revision](https://github.com/microsoft/fluentui-emoji/tree/1ffb34c752ecf5d402f04cfb4b392c77f57c54bc/assets).
Keep its lighting, transparent padding and original colors. Convert to RGBA,
resize inside 96 × 96 with Lanczos and export transparent WebP at quality 85,
method 6. Register the asset with a static `?inline` import in
`src/illustration/index.tsx` so its first render includes the image. Specify both
dimensions on the host. Startup and mounted navigation reference the same file.
The Trophy, Video Game and Robot in the Illustration catalog are the references
for metal, plastic and faces. A new board motif uses its playing colors and
a recognizable arrangement of pieces. Review it at 40 px, in the cover grid,
and centered above the game menu title at 112 px on phones and 128 px on desktop.

Every `GameTile` is drawn the same way: a rounded body in the board's frame
color, the playing surface set inside it, matte flat fills, one rim light at
the upper left and a contact shadow under each piece. No gloss gradients, so
no icon is shinier than its board.

Compare a new layout with the reviewed release-build captures for
[phone](https://github.com/user-attachments/assets/d0d5aa95-d69a-4c91-a14f-751834244598)
and [desktop](https://github.com/user-attachments/assets/2fb011c3-9507-4733-a475-7334ff94e2d2)
at revision `8a4e21462d`. Look at the size of the pieces, the edges of the
controls and the contrast between the board and its surroundings. The hosted
`tabletop-review` captures the current implementation.

Functional controls use the [Fluent UI System Icons Regular collection](src/icons.ts).
Its default glyph is 20 px. Give an icon-only button an accessible name and
preserve its interactive target when changing the size of its glyph.

### The sound of the game table

Sound is a theme, decided like `--ui-finish-*`: the design system says *what
just happened* and the app's sound theme says what that sounds like. The
vocabulary is `UiCue` (`UI_CUES` in `src/theme-context/index.tsx`): a closed
list of moments in the table's own words (`press-primary`, `tab`, `toggle-on`,
`tick`, `picker-select`, `success`, `error`, `space-joined`, ...), never a
sound id. Every name is emitted by something: a name nothing plays is deleted,
and `cue-vocabulary.test.ts` fails on one. A component calls `useUiCue()` and names the moment; with no theme
mounted (stories, tests, previews) the port is silent, so nothing depends on
sound.

`ui-cue-policy.ts` sets the volume for navigation and picks one cue when a
gesture raises several. It drops repeated cues within 30 ms, spaces slider
ticks at least 45 ms apart, and plays the same outcome at most once per
250 ms. `UiCueSoundProvider` in `@libs/app-root-client-ts` binds each cue to
its recording in `UI_SOUND_THEME`. The sound engine honours mute, master
volume and reduced motion. A new effect interrupts the previous effect, even
if that effect is still loading.

What every component plays:

- **Presses**: `Button`, `FloatingActionButton`, `IconButton`, `Pressable`,
  `MenuRow` and the rest play `press-primary`, `press-secondary`,
  `press-destructive` or the quiet `press` by intent; a locked button plays
  `warning`, a retry `retry`. `cue` on a button, icon button or pressable
  names another moment (`cancel`, `back`) or `none` when what the press
  opens already plays its own.
- **Choices**: `Switch` (`toggle-on` / `toggle-off`), `Checkbox`
  (`check-on` / `check-off`), `RadioGroup` and single `ChipGroup` (`choose`),
  `SegmentedControl`, `Chip` and menus (`pick`), `Tabs` and the tab bar
  (`tab`), `NumberStepper` (`step-up` / `step-down`), `RangeControl`
  (`tick` while it moves, `commit` on release), `Select` and `Combobox`
  (`picker-open`, `picker-select`), `PaginationControls`
  (`page-forward` / `page-back`), `Collapsible` and `DisclosureCard`
  (`expand` / `collapse`).
- **Fields**: `FormField`, and a `TextInput` or `Textarea` on its own, play
  `validation-error` when the field turns invalid and `validation-success`
  when it turns valid again: once per change, never for the state it first
  shows, never while the message changes or the person types. A control inside
  a `FormField` leaves the sound to the field.
- **Surfaces**: a modal (`modal-open` / `modal-close`), a menu or popover
  (`menu-open`), a menu action that names its own moment with `cue`
  (`archive`) in place of the menu's `pick`, a `Notice` inside a `ToastStack`
  (`toast`, `info`, `warning` or `error` by tone), a file taken or refused
  (`drop-accepted` / `drop-rejected`), a copy (`copy`).
- **Outcomes**. `useMutationButton`, `MutationStep` and `MutationModal` give
  each attempt one cue when the result arrives. A success plays `success`,
  and a failure plays `error`. `successCue` and `errorCue` name a more specific
  outcome such as `space-joined` or `delete`. If a separate surface presents
  a refusal, a mutation button's operation returns `'declined'` to reset the
  action to idle and leave the cue to that surface. A `ResponsiveSurface`
  with `kind="alert"` plays `warning` when it opens.
- **The game board**: a board voices what a person stages, never the move
  they commit. Choosing a tile, card, tool or region plays `choose`, taking
  one back `cancel`, setting a tile or ship down `pick`, a magnifier `tick`, a
  refused card `warning`, opening a puzzle `forward`. A direction step, a disc
  dropped, a card played, a stroke or a shot is silent in the board, because
  the game's own `cues` declaration plays it from the resulting position;
  `cue` on a cell grid names another moment, or `none` where its press
  commits. Drags and steering never sound per cell or frame.
- **What happens around the person**: product code names a moment only where
  it observes a change the person did not make, through `useUiCue()`:
  `notification` (a new unread notification while the app is open),
  `connection-lost` and `connection-restored` (a connection that stayed
  missing past the settle time and its return, never the person's own choice
  to work offline), `space-person-joined` and `space-person-left` (another
  person coming into or going out of a space the device has open),
  `friend-online` and `friend-offline` (a friend newly in a live room, or
  leaving every live room, while the person has the friends list open; one
  cue for each batch of changes, none for a friend moving between rooms).
  Each plays on a transition, never for the state a screen first reads, a
  reload or the catch-up after a reconnect, and never for the person's own
  part in it.

Silent by policy: hover, focus and typing never make a sound; closing a menu
or a popover is silent, a close button leaves the sound to the surface it
closes, and a link that only navigates plays `forward` when pressed and
nothing as it loads. A field never sounds per keystroke, only when it turns
invalid or valid; the first load or reload of a list, a roster or a
connection is silent; and a person's own choice (working offline, their own
joining a space) is answered by the control they pressed, not by the moment
it causes. `cue-coverage.test.ts` in `@pkgs/ui-root-harness-ts`
parses the design system, `@pkgs/game-ui-client-ts`, `@pkgs/space-ui-client-ts`,
`@pkgs/game-board-ui-client-ts` and the Battleship, Hearts, Quoridor and
Sokoban board packages
with the TypeScript compiler and fails when a file attaches an interaction
handler to a native or SDK element without calling `useUiCue`, unless the file
is in its `SILENT` table with the reason; in the board packages that includes
pointer, touch, key and drag handlers and their listeners. `ui-cues.test.tsx`,
`ui-cues-navigation.test.tsx`, `board-cues.test.tsx` and
`ui-cue-mutations.test.tsx` record the cues each
component plays and prove it plays none without a theme.

A new component names its moments with `useUiCue()`; a moment the vocabulary
lacks is a new `UiCue` plus its line in `UI_SOUND_THEME`, never a sound id in a
screen.

## Rules

1. **Reserve the brand color for interaction.** Use `tint-active` for the
   main action, `tint` for links, and `tint-subtle` with `on-primary-soft` for
   selection. A player’s “You” tag uses the brand ink. Use `reward` for earned outcomes. Give status its named hue and a word or icon. Game pieces,
   seat colors and artwork keep their own palettes.
2. **Pick a role, never a size.** Text is `P` / `Text` with a `variant`
   (`body`, `rowTitle`, `bodyBold`, `label`, `caption`, `footnote`,
   `sectionLabel`, `stat`, `mono`) or `H1`–`H6` with a `size` (`displayXl`,
   `title`, `heading`, `subtitle`, `navigationTitle`, `label`, `stat`).
   `rowTitle` is the title of a row or card a screen lays out itself (body at
   semibold weight, as `MenuRow` sets its own), so the thing never weighs less
   than the action beside it. Each role wears
   one of the eight text styles; the mapping is in `hosts.css` and
   `docs/ui-overhaul/DECISIONS.md`. `numeral` (tabular figures) for
   ratings, clocks, prices and counts; counts from 1,000 are compact
   (`formatCompactNumber`: 12.4K). Nothing renders below 12px.
3. **Two faces.** Fredoka 600 carries display, titles, headings and key
   labels, never below 16px. Nunito Sans carries copy, labels and every
   number (tabular figures). Mono is for code and identifiers, never for
   numbers or labels. Google sign-in alone uses its mandated, self-hosted
   Google Sans Medium.
4. **Lists are panels.** Group rows in a `MenuSection` / `MenuList` (or
   `MainMenuScreen` for destinations): a continuous `surface` inside one hairline,
   the card radius, hairlines between rows inset to the text column. A row never
   paints its own radius or border. Never stack separate cards to make a list.
4a. **Nobody is an icon.** A person without a picture is the `Avatar`
   placeholder, never an outlined glyph in a ring. `icon` on an `Avatar` is
   for things that are not people: a bot, a game, a device.
5. **Choose corners by role.** Use the control radius for actions and
   choices. Use the small radius for metadata, the card radius for a group
   of choices, and the sheet radius for a dialog or board. Reserve round
   silhouettes for identity, small counts and floating controls.
6. **Light comes from the upper left.** Seat the whole list on one raised
   panel. Recess typed values and tracks into it. Mold a lower wall on a
   filled key and compress it when pressed. A movable counter catches light
   along its crown, a socket holds shadow along its upper lip. In a component
   stylesheet pair a `--ui-finish-*` with the `--ui-elev-*` of the same role
   (see [the physical model](#the-physical-model)) and draw an outline as a
   `0 0 0 var(--ui-ring-*)` layer. Piece, slot and action finishes layer over
   the underlying seat or intent color. Overlay depth separates a sheet from
   the table.
7. **One bar at a time.** The shell has three states, and only one bar
   shows in each. **A, the app:** wide layouts float the `AppBar`
   (`AppFrame` `header`) at the top of the column: logo, the destinations
   centered as raised plastic tiles (`aria-current="page"` on the current
   one), then the account. On a subscreen the destinations give way to the
   screen's breadcrumbs (`usePublishBreadcrumbs`), and the page keeps only
   its own title. Compact screens keep their own title/back bar and
   navigate from the floating `BottomTabBar`. **B, a space is open:** its
   `SpaceBar` replaces the app bar (`useSetAppFrameHeader(false)`); the two
   never stack, so a board keeps the window's height. The space's bar is
   raised plastic washed with the space's accent, so a person
   always knows they are inside a space, and it keeps the notifications
   bell in sight (`AppFrameChromeProvider` `notifications`). **C, a space is
   minimized:** the app bar returns with the space's `LiveSpacePill` inside
   it, before the account (`usePublishLiveSpace`); on a phone the pill floats
   above the tab bar (`BottomTabBar` `dock`). Neither takes room in the
   layout, so a space appearing or ending never moves the page. Minimizing runs through `runShellTransition`:
   the open space and its pill share the `live-space` view-transition name,
   so the space shrinks into the pill, a plain fade under reduced motion.
   Reopening from the pill is immediate.
   **Left-aligned.** Header titles sit after the back control and line up
   with the body. Only identity heroes and full-screen empty states center.
8. **Each fact is its own tag.** Metadata strips are rows of `Badge`s, never
   strings joined with `·`. Every tag is one shape, one type size and
   sentence case; only the tone changes: a status is the `subtle` wash
   (`Live`, `Current`, `Friends`, `Host`), a count the `solid` fill.
9. **Motion answers a person.** Use the fast transition for hover, the
   normal transition for selection, and the slow transition for surfaces.
   What comes also goes: a dialog, menu, popover, toast or disclosure body
   fades out the way it came in, a step faster, and takes no input while it
   leaves (`createPresence` in `src/presence.ts`, the exit rules in
   `src/motion.css`). A surface that can come and go is never mounted
   behind a bare `<Show>`.
   A filled key rises a hair under a precise pointer and sinks when pressed;
   keys, switch thumbs and selected segments settle on the `spring` curve.
   A game event worth a moment (a win) may play one `celebrate` burst that
   never blocks a control or carries meaning the words do not. Animate
   `transform` and `opacity` only. Both the device and in-app
   reduced-motion settings keep everything still.
10. **One activity indicator.** Every wait shows `Spinner` (eight ticks,
    stepping once a second): alone, in `LoadingState`, inside a loading
    `Button`, and on the boot screen in `index.html`. A whole-screen wait
    (boot and every `fill` `LoadingState`) shows it at 40px; inline waits at
    24px, and controls at 16px. There are no skeletons and no indeterminate
    bars: a wait is a spinner, and a `ProgressBar` is only for work with a known
    total. A wait never flashes: `LoadingState` and a bare `Spinner` stay
    invisible until they have outlasted the reveal delay, a wait is shown only
    for data the device does not hold yet and replaces what it waits for
    rather than sitting beside it, a `Loading` fallback
    is `null` or a `LoadingState` (`no-undelayed-loading-fallback.grit`),
    and a screen that changes what it shows keeps the rows around it
    mounted (a shell takes its content as a slot, never as an element it
    reads).
11. **What comes and goes floats; what a control did stays on it.** An
    alert about a condition that comes and goes (no connection, the host
    away, a refused change, a draw offered, an opponent away) is a card in
    the one `ToastStack`, floating over the top of the screen, never a row
    in the page's flow: nothing under it (a game board above all) moves when
    it appears or clears. An outcome that ends a phase (a game over) is a
    dialog (`GameResultDialog`). What a control did stays on the control
    (`useMutationButton`, `MutationModal`, `FormActionsFooter`).
    `ui-root-harness-ts/tests/toast-stack.test.tsx` holds it to the screen.

## Composition

Atomic Design is the composition law, from [Brad Frost's
hierarchy](https://atomicdesign.bradfrost.com/chapter-2/). The modules stay
flat. `pkgs/` cannot grow `atoms/` or `molecules/` folders, and a page that
knows a route or a query stays in the feature that owns that fact.

| Level | What it is | Where it lives |
| --- | --- | --- |
| Atom | A role, an icon, a button, a field, a switch, the panel surface | this package |
| Molecule | A row, a chip, a clock, a choice, a menu row | this package |
| Organism | A menu section, a screen header, a game section, a dialog | this package |
| Template | The screen families below, built on `ScreenBase` / `EmbeddedScreen` | this package |
| Page | A feature screen that passes data into a template | `libs/*-client` |

Every page is one of two archetypes, and never both:

| Archetype | When | Top bar |
| --- | --- | --- |
| `ScreenBase` | A routed screen that owns the viewport: a tab, a settings page, a profile | Its own: back, title, actions |
| `EmbeddedScreen` | A screen shown inside a host's chrome: anything in a space | The host's. It never draws a second one |

`MainMenuScreen` (a menu of destinations) and `GameScreen` (a game) are
`EmbeddedScreen`s, so they share its width, edge padding and `ScreenIntro`
title block. A screen that needs a body title uses `ScreenIntro`; nothing
else draws an `h1`. Two bars stacked on one screen is always a bug: the inner
screen is the wrong archetype.

A page does not paint. It composes a template and hands it data. A second
type scale, a second card, or a one-off color is a missing atom, not a
screen decision.

### Screen families

Choose a family before assembling a page. Templates own measure, section
rhythm, scrolling, and placement of controls; features supply content and
callbacks. No template knows routes, permissions, queries, chess, or a game
protocol. Import each from its matching kebab-case module export.

| Template | Composition | Current consumers |
| --- | --- | --- |
| `SpaceStageTemplate` + `SpaceLauncher` | The space's row 1, its people row and a page in the stage; the launcher is the page while a game is chosen | The space's game choice |
| `MainMenuScreen` | Intro, one destination panel, helper and footer | A game's own menu (`GameMenuScreen`) |
| `GameScreen` + `GameSessionLayout` | Intro, title row, notices, setup, play stage, status, actions, optional record rail and watching footer ([`@pkgs/game-ui-client-ts` `docs/GAME_UI.md`](../game-ui-client-ts/docs/GAME_UI.md)) | Custom and matchmaking games |
| `GameSetupPanel` | Choices, primary commands, secondary options | Create a game session, find an opponent |
| `PuzzleScreen` | Fixed feed / coaching, fitted board, legend, timeline, actions and overlay | Puzzle play |
| `GameReviewScreen` | Review stage, timeline, actions and optional record rail | Puzzle review |
| `FormScreen` | Scrolling editor, shared Save / Cancel footer | Username and avatar editors |
| `MenuScreen` | Scrolling groups of `MenuSection` / `MenuList` | Settings, profile settings, account, devices, preferences |
| `ProfileScreenLayout` | Identity, identity actions, supporting sections; side by side once the column is wide enough | Own profile; `ProfileIdentity` also groups another person's identity |
| `CollectionScreen` | Fixed search / filters / notices, independently scrolling content | Spaces, friends, search, inbox |
| `ContentScreen` | Readable scrolling details, documents or state explanations | Privacy, billing, link outcomes, administration |

Every page sits on one canvas, `background`, edge to edge at every width;
only wells (inputs, tags, notices) take a `surface` tone. Every page column
shares one 720px measure (`screen-measure.ts`), so the column never jumps
between tabs: `menu` for `MenuScreen`, `FormScreen`, `MainMenuScreen`
and Storybook; `prose` for `ContentScreen`; `list` for
`CollectionScreen` and `ProfileScreenLayout` (its identity column beside its
sections); `full` for game stages with a rail. Compact hosts cap and center the
column. On desktop every screen starts at the frame column's leading edge
(the edge an open space's top bar uses), so content never jumps sideways
between screens, and `menu` / `list` screens use the whole column on
purpose: a `MenuScreen`'s sections put their label beside their rows (with
an optional one-line `description` under the label there; a phone shows the
label alone), and a `CollectionScreen` can add a 320px `aside` of context. A
`ProfileScreenLayout` that wide sets its sections in two columns beside the
identity card, the first (the most timely) down the left. Only `prose` keeps a
720px reading measure (`useScreenMeasure`). The title block (the wide page
header, or `ScreenIntro`) sits in the same column, so the title lines up
with the content. Narrow layouts retain the 16px page inset.
`ScreenColumn` gives routed reading bodies and form footers that measure and
section rhythm. `GameLayout` stacks
the stage before the rail on phones and places the rail beside it on wide
screens; without a rail, the stage uses the full width. Toggling the rail
does not remount the play surface.

`ContentScreen` owns the scrolling body and measured footer once; `MenuScreen`,
`FormScreen` and `ProfileScreenLayout` compose it. Optional slots resolve Solid
children before deciding whether to allocate space: a false `<Show>`, empty
fragment, or `null` never reserves a rail, heading, divider, or footer. Zero
remains valid content. `createScreenSlot` supplies that shared contract.

`FormScreen` owns a native HTML form. Enter and the Save button use one mutation
controller, respect native field validity and the submit action's disabled state,
and prevent duplicate submissions during loading or success feedback. The footer
announces loading, success and error labels without removing them from the button.
Replacing submit or cancel props updates their labels, callbacks and availability.
Use `FormActionsFooter` for a standalone action row; a `FormScreen` already owns
its footer, so it never needs a second one in the body.

`CollectionScreen` puts fixed controls above a shrinking content region. Supply
search, filters and connection notices through `controls`; put the independently
scrolling list or state explanation in the body. Features never relay header
actions through effects just to reach the template.

`PuzzleScreen` reserves room for controls before fitting the board. Its
`boardAspectRatio` defaults to one, and accepts a finite positive width / height
ratio for rectangular boards. Invalid ratios throw rather than emitting invalid
CSS. The feature supplies the board, choices, commands, waiting state and
completion feedback. Setup, play and completed states use the same session
slots for every game mode; a game never defines a second screen scaffold.
Puzzle completion feedback, announcements and optional dialogs belong in its
`overlay` slot, inside the same screen boundary as the board and controls.

Explore **Templates** in Storybook (`bun storybook`). Every family has CSF
stories beside their production implementation in `src/<component>/`. Each slice keeps its component styles and fixtures together. Source JSDoc is the component documentation. Shared visual foundations stay at the package root.
Custom and matched examples include setup, play, completion and replay;
the matched example also exposes waiting and cancellation. The form example
shows native submission and failed-save recovery without leaving the editor,
and history opens a review.
Examples run inside a bounded viewport to exercise scrolling and pinned
chrome. Their composition contracts run in compact / wide
layouts in `../ui-root-harness-ts/tests/screen-layout-contract.test.tsx`.
`screen-layout-regression.test.tsx`, `form-screen.test.tsx` and
`puzzle-screen.test.tsx` in that harness pin the empty-slot, native-submit,
reactive-prop and invalid-ratio regressions. These are DOM composition and
interaction checks; rendering both layout modes alone is not pixel geometry
or overflow evidence.

`PathGridBoard` is the rectangular path surface for game-owned players and
editors. Its six closed path colors come from the shared tokens and meet the
glyph contrast threshold against the canvas. They identify
game pieces, never application actions. Labels identify every endpoint;
unfinished paths are dashed and connected endpoints have a double outline.
The consumer supplies rules, accessible cell names and callbacks. The surface
owns pointer capture that survives leaving the board (samples clamp to the
nearest edge cell), crossed-cell sampling, ghosted retracting lines, a cell
flash for refused steps and stable keyboard cell buttons. It fills the box its
container gives it with square cells.
Its explorer example shows every color, connected and unfinished paths, and
disabled controls; the UI harness checks input and focus contracts.

Patterns follow the open spec for that control: the HTML button, the
fieldset and radio group, the WAI-ARIA switch, checkbox, dialog and
disclosure, and CSS custom properties for every token. Contrast is WCAG 2.2
AA (`palette-contrast.test.ts`). Pointer targets stay at least 24px, and a
primary control is 44px. Color never carries a state alone: a chosen control
is also `aria-current`, `aria-pressed`, or a checked radio.

Shared host styles finish the browser surfaces: fields use the surface tone,
placeholders retain their token contrast, and scrollbars use the neutral outline
ink. Display headings balance across lines; inline links keep an underline at
rest so they remain identifiable in achromatic copy. Field hover feedback is
reserved for a precise pointer and editable controls.

## Guard rails

`ProgressBar` is the one progress indicator: with a `label` it shows the
name, percentage and optional description. It takes a fraction from zero to one
of work whose total is known; a wait of unknown length is the `Spinner`, never
an indeterminate bar. Announce completion only after the operation succeeds.

`AppRouterProvider` guards navigation and browser reloads while shared mutation
controls are loading. Mount `PendingNavigationConfirmation` inside the app's
localization and surface providers. Register other cancellable work with
`usePendingOperation`, and wrap embedded content changes with
`useConfirmNavigation` before unmounting their owner. Finishing the work clears
the warning and allows the requested departure.

The rules are enforced, so the easy path is the right one:

- The Tailwind theme (`src/theme.css`) is locked to these tokens: the stock
  palette, type scale, weights, leading, tracking, radii, shadows, easings,
  animations, measures and breakpoints are cleared, so `text-red-500`,
  `font-black`, `rounded-3xl`, `shadow-lg` and `2xl:` do not exist, and the
  shadcn lint (`no-unknown-classes`) rejects them.
- The monorepo's design-vocabulary lint (`libs/tools-harness-ts/scripts/design-vocabulary.ts`)
  fails every UI package that writes an arbitrary value (`w-[37px]`), a raw
  color (TS, TSX or CSS), a step off the 4px grid (`gap-1.5`) or `dark:`.
  Component packages also may not pick type or shadows.
- The physical model is linted the same way (`libs/tools-harness-ts/scripts/design-materials.ts`):
  a finish paired with another role's elevation, a rounded surface plate with
  no finish or elevation, a ring at a literal width, scripted paint, and
  `text-shadow` / `backdrop-filter` in the design system fail `lint`; board
  packages keep their own materials and gradients only where the narrow
  `DRAWN_GRADIENTS` list in `design-vocabulary.ts` names the drawing rule.
- Product packages (`libs/*-client`, the apps, the feedback and harness
  consoles) may not write a DOM element or a `class` / `classList` / `style`
  attribute at all (`design-composition.ts`): a screen is a composition of
  these components, and a look it needs is a variant here.
- Every stylesheet, the design system's own included (only the generated
  `tokens.css` defines values), reads type, radius, spacing and motion from
  the tokens:
  `design-literals.ts` rejects a raw `font-size`, `font-weight`,
  `font-family`, `font` shorthand, `border-radius`, `padding` / `margin` /
  `gap` length, or a `transition` / `animation` duration or easing. Zero,
  `50%` circles, `em` ratios, unitless leading, custom-property definitions,
  `@font-face` descriptors and a `steps()` activity indicator pass; text in a
  scaled SVG drawing takes its size as an attribute in the drawing's units. Every rule here runs in each UI
  package's `lint`, which Verify PR runs for every affected package.
- Retheme by editing primitives: `bun run tokens:generate` rewrites
  `tokens.css`, and every role, finish and elevation follows. At run time,
  overriding a primitive variable (`--ui-color-primary`) repaints the roles
  that alias it.
- `palette-contrast.test.ts` fails a palette that drops below AA;
  `theme-artifacts.test.ts` fails a theme that drifts from the tokens; each
  app's `startup-shell.test.ts` checks its first paint against the tokens.
  The product's opening document paints the canvas, the brand mark, the name
  and the activity indicator as one fixed overlay: the app stays hidden until
  its first route has settled and its fonts have loaded (or a slow font has
  waited 2.5 seconds), then replaces the overlay in one frame, so nothing drawn
  before it can shift. A startup that stalls offers Reload after 8 seconds.

## A new screen

```tsx
<MenuScreen
  screenId="table-settings"
  breadcrumbs={[{ name: <Trans>Settings</Trans>, href: '/more' }, { name: <Trans>Table</Trans> }]}
>
  <MenuSection title={<Trans>Table</Trans>} footer={<Trans>Applies to every space you host.</Trans>}>
    <MenuRow leading={<ClockIcon size={24} color="icon" />} title={t`Clock`} value={t`5 min`} onClick={openClock} />
    <MenuRow title={t`Sounds`} trailing={<Switch value={on()} onValueChange={setOn} aria-label={t`Sounds`} />} />
  </MenuSection>
  <EmptyState variant="compact" title={t`No guests yet`} body={t`Share the space link to invite people.`} />
</MenuScreen>
```

`MenuScreen` gives the header, measure, section rhythm, insets and scrolling;
`MenuSection` gives the panel;
`EmptyState`, `Notice`, `Button` and `Badge` the rest. If a screen needs
something none of them express, add it here as a component, not as classes in
the screen. Editors choose `FormScreen` and supply `submit` / `cancel` actions;
the template places their feedback in the footer.

Within a menu or list, use one family for the leading pictures on sibling rows. Use regular system icons for settings and commands, or Flat illustrations for illustrated choices. Trailing controls and status indicators keep their functional meanings.

## Choosing an overlay

| Task | Component | Behavior |
| --- | --- | --- |
| Run a quick command or switch items | `OverflowMenuButton` for commands, `Popover` for mixed controls | Opens beside its trigger. Escape and an outside press dismiss it. |
| Confirm an important decision | `ConfirmationModal` or `ResponsiveSurface presentation="modal"` | Centers the decision and keeps keyboard focus inside. |
| Browse or manage substantial content | `ResponsiveSurface` | Opens a side drawer on desktop and a bottom sheet on mobile. The header stays accessible while the body scrolls. |
