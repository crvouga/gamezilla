# Mode screens

A space's game modes — Play with friends, Play against bots, Find opponents,
Solve puzzles — all have the same shape:

```
main (the game's choices)  <-->  Setup  <-->  Play
```

Nothing else. If a change needs another arrow or another screen, the change is
wrong.

## The rules

1. **Two screens.** A mode renders `ModeScreens` from
   `@libs/spaces-client-ts/mode-screens` with a `setup` and a `play`. There
   are no other places, sub-screens or stored "where am I" values: no
   `useScreenPlace`, no `useNavigationState`, no `place` props.
2. **Which screen is computed, never stored.** `playing` is true when
   something is going (a game under way, a search waiting, a puzzle being
   solved) or when something finished that the mode still shows. Use
   `useShownInMode` from `@libs/spaces-client-ts/use-mode-visit` for the
   "still shows" part. A finished game's result is shown on the Play
   screen, in place.
3. **Back is fixed.** `ModeScreens` owns the Back button:
   - Play → `leavePlay`: confirm resign/abort if a game is going, stop a
     search, put a finished result away with `useModeVisit().dismiss(id)`.
     The data then says "not playing", so Setup shows.
   - Setup → `leaveSetup` (cancel any half-made game you own), then main.
4. **Entering a mode lands on Setup**, unless something is going (then Play).
   Main never jumps to Play: Start / Find / Solve buttons live on Setup.
5. **Leaving forgets.** Leaving a mode clears what finished there. Coming back
   starts fresh. Only something still going survives.
6. **No nested screens.** Options, clock, time control, difficulty, seats,
   invitations and puzzle settings are inline sections of Setup. Extra things
   on Play (move list, commands, rating change) are inline, or a modal sheet
   that closes back to the same screen and is not remembered.
