----------------------------- MODULE matchmaking -----------------------------
(***************************************************************************)
(* Opponent search as shipped: SearchCommands.begin/stop run inside sync   *)
(* mutations, formGameMatches runs inside the chess.form-opponent-match    *)
(* outbox consumer on any number of server instances, and game creation,   *)
(* game end, rematch and account withdrawal flip matchmaking_owners        *)
(* availability. Every transaction is one TLA+ step unless a guard below   *)
(* is switched off; formation is several steps so a crash can land between *)
(* them.                                                                   *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets, Sequences, TLC

CONSTANTS
  Players, Pools, Workers, RatedHigh, Blocked, MaxRadius,
  MaxSearches, MaxGames, MaxLeaves, MaxCrashes, MaxWithdraws, MaxRematches,
  Serializable,
  OneTransaction,
  FormLiveOnly,
  FormAvailableOnly,
  FormCurrentOnly,
  BeginNeedsAvailable,
  BeginRefusesSecond,
  CheckRestriction,
  CheckWindow,
  MarkUnavailable,
  RestoreOnEnd,
  RematchNeedsCurrent,
  AssertFree,
  RetryWhileWaiting

SearchIds == 1..MaxSearches
GameIds == 1..MaxGames
NoGame == 0

VARIABLES
  sOwner, sPool, sAge, sState,
  current, avail, gone,
  gPeople, gState, lastGame,
  rows, left, badMatch, threw,
  nextSearch, nextGame, events, retry,
  pc, claim, dirty, done, cur, pend,
  leaves, crashes, withdraws, rematches

searchVars == <<sOwner, sPool, sAge, sState>>
ownerVars == <<current, avail, gone>>
gameVars == <<gPeople, gState, lastGame>>
historyVars == <<rows, left, badMatch, threw>>
counterVars == <<nextSearch, nextGame, events, retry>>
workerVars == <<pc, claim, dirty, done, cur, pend>>
budgetVars == <<leaves, crashes, withdraws, rematches>>
vars == <<searchVars, ownerVars, gameVars, historyVars, counterVars,
          workerVars, budgetVars>>

AnyPlayer == CHOOSE p \in Players : TRUE
AnyPool == CHOOSE g \in Pools : TRUE

Min(a, b) == IF a < b THEN a ELSE b
Gap(p, q) == IF (p \in RatedHigh) = (q \in RatedHigh) THEN 0 ELSE 1
Live(s) == sState[s] = "live"
Ongoing(p) == {g \in GameIds : gState[g] = "ongoing" /\ p \in gPeople[g]}
Pair(s1, s2) == {sOwner[s1], sOwner[s2]}

(* The rule a created match must satisfy, written independently of the    *)
(* guards: one pool (game and time control), two people, no block between *)
(* them, ratings within both searchers' grown radius.                     *)
Compatible(s1, s2) ==
  /\ sOwner[s1] # sOwner[s2]
  /\ sPool[s1] = sPool[s2]
  /\ Pair(s1, s2) \notin Blocked
  /\ Gap(sOwner[s1], sOwner[s2]) <= Min(sAge[s1], sAge[s2])

(* acceptsPair in formMatches.                                            *)
Accepts(s1, s2) ==
  /\ sOwner[s1] # sOwner[s2]
  /\ sPool[s1] = sPool[s2]
  /\ CheckRestriction => Pair(s1, s2) \notin Blocked
  /\ CheckWindow => Gap(sOwner[s1], sOwner[s2]) <= Min(sAge[s1], sAge[s2])

PendSearches(w) ==
  UNION {{pend[w][i].s1, pend[w][i].s2} : i \in 1..Len(pend[w])}
PendOwners(w) == {sOwner[s] : s \in PendSearches(w)}

(* Rows an uncommitted formation has updated: the two waiting rows, and   *)
(* with MarkUnavailable every live row of their owners (changeAvailabilities). *)
Locked(s) ==
  \E v \in Workers :
    \/ s \in PendSearches(v)
    \/ MarkUnavailable /\ Live(s) /\ sOwner[s] \in PendOwners(v)
OwnerLocked(p) == MarkUnavailable /\ \E v \in Workers : p \in PendOwners(v)

ViewLive(w, s) ==
  /\ Live(s)
  /\ s \notin PendSearches(w)
  /\ ~(MarkUnavailable /\ sOwner[s] \in PendOwners(w))
ViewAvail(w, p) == avail[p] /\ ~(MarkUnavailable /\ p \in PendOwners(w))
(* waitingRows: w.deleted_at IS NULL AND o.available AND o.current_id = w.id *)
Eligible(w, s) ==
  /\ sState[s] # "unused"
  /\ FormLiveOnly => ViewLive(w, s)
  /\ FormAvailableOnly => ViewAvail(w, sOwner[s])
  /\ FormCurrentOnly => current[sOwner[s]] = s

CanPair(w, g, s1, s2) ==
  /\ s1 < s2
  /\ sPool[s1] = g /\ sPool[s2] = g
  /\ Eligible(w, s1) /\ Eligible(w, s2)
  /\ Accepts(s1, s2)

(* Every committed write aborts a concurrent SERIALIZABLE formation that  *)
(* read before it (first committer wins); the end state is that of some   *)
(* serial order, which is what Postgres SSI guarantees.                   *)
Touch(except) ==
  dirty' = [v \in Workers |-> IF v # except /\ pc[v] # "idle" THEN TRUE
                               ELSE dirty[v]]

-----------------------------------------------------------------------------

Init ==
  /\ sOwner = [s \in SearchIds |-> AnyPlayer]
  /\ sPool = [s \in SearchIds |-> AnyPool]
  /\ sAge = [s \in SearchIds |-> 0]
  /\ sState = [s \in SearchIds |-> "unused"]
  /\ current = [p \in Players |-> 0]
  /\ avail = [p \in Players |-> TRUE]
  /\ gone = [p \in Players |-> FALSE]
  /\ gPeople = [g \in GameIds |-> {}]
  /\ gState = [g \in GameIds |-> "none"]
  /\ lastGame = [p \in Players |-> NoGame]
  /\ rows = {}
  /\ left = {}
  /\ badMatch = FALSE
  /\ threw = FALSE
  /\ nextSearch = 1
  /\ nextGame = 1
  /\ events = 0
  /\ retry = FALSE
  /\ pc = [w \in Workers |-> "idle"]
  /\ claim = [w \in Workers |-> "none"]
  /\ dirty = [w \in Workers |-> FALSE]
  /\ done = [w \in Workers |-> {}]
  /\ cur = [w \in Workers |-> <<>>]
  /\ pend = [w \in Workers |-> <<>>]
  /\ leaves = 0
  /\ crashes = 0
  /\ withdraws = 0
  /\ rematches = 0

(* beginOpponentSearch -> SearchCommands.begin; enqueues OpponentRequested. *)
Begin(p, g) ==
  LET s == nextSearch IN
  /\ ~gone[p]
  /\ s \in SearchIds
  /\ ~OwnerLocked(p)
  /\ BeginNeedsAvailable => avail[p]
  /\ BeginRefusesSecond => ~(current[p] # 0 /\ Live(current[p]))
  /\ sOwner' = [sOwner EXCEPT ![s] = p]
  /\ sPool' = [sPool EXCEPT ![s] = g]
  /\ sAge' = [sAge EXCEPT ![s] = 0]
  /\ sState' = [sState EXCEPT ![s] = "live"]
  /\ current' = [current EXCEPT ![p] = s]
  /\ nextSearch' = s + 1
  /\ events' = events + 1
  /\ Touch("none")
  /\ UNCHANGED <<avail, gone, gameVars, historyVars, nextGame, retry,
                 pc, claim, done, cur, pend, budgetVars>>

(* stopFindingOpponent -> SearchCommands.stop: removed only if still live. *)
Leave(s) ==
  /\ leaves < MaxLeaves
  /\ Live(s)
  /\ ~gone[sOwner[s]]
  /\ ~Locked(s)
  /\ sState' = [sState EXCEPT ![s] = "left"]
  /\ left' = left \cup {s}
  /\ leaves' = leaves + 1
  /\ Touch("none")
  /\ UNCHANGED <<sOwner, sPool, sAge, ownerVars, gameVars, rows, badMatch,
                 threw, counterVars, pc, claim, done, cur, pend, crashes,
                 withdraws, rematches>>

(* Time passes: every waiting search's radius grows, up to MaxRadius.     *)
Tick ==
  /\ \E s \in SearchIds : Live(s) /\ sAge[s] < MaxRadius
  /\ sAge' = [s \in SearchIds |-> IF Live(s) THEN Min(sAge[s] + 1, MaxRadius)
                                  ELSE sAge[s]]
  /\ UNCHANGED <<sOwner, sPool, sState, ownerVars, gameVars, historyVars,
                 counterVars, workerVars, budgetVars>>

Restored(people) ==
  [p \in Players |-> IF RestoreOnEnd /\ p \in people THEN TRUE ELSE avail[p]]

(* A game ends (result, resignation, flag, settle-due-game); the server   *)
(* save calls changeAvailabilities(people, true).                         *)
EndGame(g) ==
  /\ gState[g] = "ongoing"
  /\ \A p \in gPeople[g] : ~OwnerLocked(p)
  /\ gState' = [gState EXCEPT ![g] = "over"]
  /\ avail' = Restored(gPeople[g])
  /\ Touch("none")
  /\ UNCHANGED <<searchVars, current, gone, gPeople, lastGame, historyVars,
                 counterVars, pc, claim, done, cur, pend, budgetVars>>

(* createMultiplayerGame's changeAvailabilities(people, false): owners    *)
(* become unavailable and every live search of theirs is withdrawn.       *)
Withdrawn(people) ==
  IF MarkUnavailable
  THEN [s \in SearchIds |-> IF Live(s) /\ sOwner[s] \in people
                            THEN "withdrawn" ELSE sState[s]]
  ELSE sState
Unavailable(people) ==
  IF MarkUnavailable
  THEN [p \in Players |-> IF p \in people THEN FALSE ELSE avail[p]]
  ELSE avail

(* answerRematch accepted: requireBothFree then createMultiplayerGame.    *)
Rematch(g) ==
  LET people == gPeople[g]
      n == nextGame
  IN
  /\ rematches < MaxRematches
  /\ gState[g] = "over"
  /\ n \in GameIds
  /\ \A p \in people :
       /\ ~gone[p]
       /\ ~OwnerLocked(p)
       /\ ~\E s \in SearchIds : Live(s) /\ sOwner[s] = p
       /\ RematchNeedsCurrent => lastGame[p] = g
  /\ gState' = [gState EXCEPT ![n] = "ongoing"]
  /\ gPeople' = [gPeople EXCEPT ![n] = people]
  /\ lastGame' = [p \in Players |-> IF p \in people THEN n ELSE lastGame[p]]
  /\ avail' = Unavailable(people)
  /\ sState' = Withdrawn(people)
  /\ nextGame' = n + 1
  /\ rematches' = rematches + 1
  /\ Touch("none")
  /\ UNCHANGED <<sOwner, sPool, sAge, current, gone, historyVars, nextSearch,
                 events, retry, pc, claim, done, cur, pend, leaves, crashes,
                 withdraws>>

(* withdrawMultiplayer (account deletion): ongoing games end, then the    *)
(* person becomes unavailable and their searches end.                     *)
Withdraw(p) ==
  LET ended == {g \in GameIds : gState[g] = "ongoing" /\ p \in gPeople[g]}
      freed == UNION {gPeople[g] : g \in ended}
  IN
  /\ withdraws < MaxWithdraws
  /\ ~gone[p]
  /\ ~OwnerLocked(p)
  /\ ~\E s \in SearchIds : sOwner[s] = p /\ Locked(s)
  /\ gState' = [g \in GameIds |-> IF g \in ended THEN "over" ELSE gState[g]]
  /\ avail' = [q \in Players |-> IF q = p THEN FALSE
                                 ELSE Restored(freed)[q]]
  /\ sState' = [s \in SearchIds |-> IF Live(s) /\ sOwner[s] = p
                                    THEN "withdrawn" ELSE sState[s]]
  /\ gone' = [gone EXCEPT ![p] = TRUE]
  /\ withdraws' = withdraws + 1
  /\ Touch("none")
  /\ UNCHANGED <<sOwner, sPool, sAge, current, gPeople, lastGame, historyVars,
                 counterVars, pc, claim, done, cur, pend, leaves, crashes,
                 rematches>>

-----------------------------------------------------------------------------
(* The formation consumer on server instance w.                           *)

(* An outbox delivery (a begin's OpponentRequested or the 5 s retry) is   *)
(* claimed and its transaction opens.                                      *)
Start(w) ==
  /\ pc[w] = "idle"
  /\ events > 0 \/ retry
  /\ IF events > 0
     THEN events' = events - 1 /\ claim' = [claim EXCEPT ![w] = "event"]
          /\ retry' = retry
     ELSE retry' = FALSE /\ claim' = [claim EXCEPT ![w] = "retry"]
          /\ events' = events
  /\ pc' = [pc EXCEPT ![w] = "work"]
  /\ dirty' = [dirty EXCEPT ![w] = FALSE]
  /\ done' = [done EXCEPT ![w] = {}]
  /\ cur' = [cur EXCEPT ![w] = <<>>]
  /\ pend' = [pend EXCEPT ![w] = <<>>]
  /\ UNCHANGED <<searchVars, ownerVars, gameVars, historyVars, nextSearch,
                 nextGame, budgetVars>>

(* formMatches for pool g: read waitingRows and plan a pair (planGroups). *)
Plan(w, g) ==
  /\ pc[w] = "work"
  /\ g \notin done[w]
  /\ \E s1, s2 \in SearchIds :
       /\ CanPair(w, g, s1, s2)
       /\ cur' = [cur EXCEPT ![w] = [s1 |-> s1, s2 |-> s2,
                                     g |-> NoGame, bad |-> ~Compatible(s1, s2)]]
  /\ done' = [done EXCEPT ![w] = @ \cup {g}]
  /\ pc' = [pc EXCEPT ![w] = "write"]
  /\ UNCHANGED <<searchVars, ownerVars, gameVars, historyVars, counterVars,
                 claim, dirty, pend, budgetVars>>

(* planGroups returns no group: only when no acceptable pair exists       *)
(* (proved in formal/lean: plan_finds_pair).                               *)
SkipPool(w, g) ==
  /\ pc[w] = "work"
  /\ g \notin done[w]
  /\ ~\E s1, s2 \in SearchIds : CanPair(w, g, s1, s2)
  /\ done' = [done EXCEPT ![w] = @ \cup {g}]
  /\ UNCHANGED <<searchVars, ownerVars, gameVars, historyVars, counterVars,
                 pc, claim, dirty, cur, pend, budgetVars>>

Release(w) ==
  /\ IF claim[w] = "event" THEN events' = events + 1 /\ retry' = retry
     ELSE events' = events /\ retry' = TRUE
  /\ claim' = [claim EXCEPT ![w] = "none"]
  /\ pc' = [pc EXCEPT ![w] = "idle"]
  /\ cur' = [cur EXCEPT ![w] = <<>>]
  /\ pend' = [pend EXCEPT ![w] = <<>>]
  /\ done' = [done EXCEPT ![w] = {}]

(* acceptGameMatch asserts nobody in the group has an unfinished game.    *)
(* When it fires the handler throws, the delivery fails and is retried    *)
(* with backoff, then parked: every pool waits on that one group.         *)
AssertFires(w) ==
  AssertFree /\
  \E p \in Pair(cur[w].s1, cur[w].s2) :
    Ongoing(p) # {} \/ p \in PendOwners(w)

(* commitGroup + onFormed. Rows the group touches must not be locked by   *)
(* another open formation (Postgres blocks the UPDATE until it ends). A    *)
(* SERIALIZABLE transaction whose snapshot is already stale fails here     *)
(* with 40001 (its write conflicts), rolls back and is redelivered.        *)
Write(w) ==
  /\ pc[w] = "write"
  /\ \A v \in Workers \ {w} :
       {cur[w].s1, cur[w].s2} \cap PendSearches(v) = {}
       /\ ~(MarkUnavailable /\ Pair(cur[w].s1, cur[w].s2) \cap PendOwners(v) # {})
  /\ IF Serializable /\ dirty[w]
     THEN /\ Release(w)
          /\ UNCHANGED <<searchVars, ownerVars, gameVars, historyVars,
                         nextSearch, nextGame, dirty, budgetVars>>
     ELSE IF AssertFires(w)
     THEN /\ threw' = TRUE
          /\ Release(w)
          /\ UNCHANGED <<searchVars, ownerVars, gameVars, rows, left, badMatch,
                         nextSearch, nextGame, dirty, budgetVars>>
     ELSE IF OneTransaction
     THEN /\ pend' = [pend EXCEPT ![w] = Append(@, cur[w])]
          /\ cur' = [cur EXCEPT ![w] = <<>>]
          /\ pc' = [pc EXCEPT ![w] = "work"]
          /\ UNCHANGED <<searchVars, ownerVars, gameVars, historyVars,
                         counterVars, claim, dirty, done, budgetVars>>
     ELSE /\ nextGame \in GameIds
          /\ rows' = rows \cup {<<cur[w].s1, nextGame>>, <<cur[w].s2, nextGame>>}
          /\ cur' = [cur EXCEPT ![w].g = nextGame]
          /\ nextGame' = nextGame + 1
          /\ pc' = [pc EXCEPT ![w] = "delete"]
          /\ Touch(w)
          /\ UNCHANGED <<searchVars, ownerVars, gameVars, left, badMatch, threw,
                         nextSearch, events, retry, claim, done, pend,
                         budgetVars>>

(* Without one transaction: each statement commits on its own.            *)
DeleteStep(w) ==
  LET mine == {cur[w].s1, cur[w].s2} IN
  /\ pc[w] = "delete"
  /\ sState' = [s \in SearchIds |-> IF s \in mine /\ Live(s) THEN "matched"
                                    ELSE sState[s]]
  /\ pc' = [pc EXCEPT ![w] = "game"]
  /\ Touch(w)
  /\ UNCHANGED <<sOwner, sPool, sAge, ownerVars, gameVars, historyVars,
                 counterVars, claim, done, cur, pend, budgetVars>>

GameStep(w) ==
  LET people == Pair(cur[w].s1, cur[w].s2) IN
  /\ pc[w] = "game"
  /\ gState' = [gState EXCEPT ![cur[w].g] = "ongoing"]
  /\ gPeople' = [gPeople EXCEPT ![cur[w].g] = people]
  /\ lastGame' = [p \in Players |-> IF p \in people THEN cur[w].g
                                    ELSE lastGame[p]]
  /\ avail' = Unavailable(people)
  /\ sState' = Withdrawn(people)
  /\ badMatch' = (badMatch \/ cur[w].bad)
  /\ cur' = [cur EXCEPT ![w] = <<>>]
  /\ pc' = [pc EXCEPT ![w] = "work"]
  /\ Touch(w)
  /\ UNCHANGED <<sOwner, sPool, sAge, current, gone, rows, left, threw,
                 counterVars, claim, done, pend, budgetVars>>

(* The delivery transaction commits: every buffered group lands at once,  *)
(* then scheduleFormationRetry queues the next pass if anyone still waits. *)
Commit(w) ==
  LET n == Len(pend[w])
      ids == [i \in 1..n |-> nextGame + i - 1]
      groupOf(s) == CHOOSE i \in 1..n : s \in {pend[w][i].s1, pend[w][i].s2}
      mine == PendSearches(w)
      people == PendOwners(w)
      matched == {s \in mine : Live(s)}
  IN
  /\ pc[w] = "work"
  /\ done[w] = Pools
  /\ IF Serializable /\ dirty[w]
     THEN /\ Release(w)
          /\ UNCHANGED <<searchVars, ownerVars, gameVars, historyVars,
                         nextSearch, nextGame, dirty, budgetVars>>
     ELSE
       /\ nextGame + n - 1 <= MaxGames
       /\ rows' = rows \cup {<<s, ids[groupOf(s)]>> : s \in mine}
       /\ sState' = [s \in SearchIds |->
                       IF s \in matched THEN "matched"
                       ELSE IF MarkUnavailable /\ Live(s) /\ sOwner[s] \in people
                            THEN "withdrawn"
                       ELSE sState[s]]
       /\ gState' = [g \in GameIds |->
                       IF \E i \in 1..n : ids[i] = g THEN "ongoing" ELSE gState[g]]
       /\ gPeople' = [g \in GameIds |->
                        IF \E i \in 1..n : ids[i] = g
                        THEN LET i == CHOOSE i \in 1..n : ids[i] = g
                             IN Pair(pend[w][i].s1, pend[w][i].s2)
                        ELSE gPeople[g]]
       /\ lastGame' = [p \in Players |->
                         IF p \in people
                         THEN ids[CHOOSE i \in 1..n :
                                    p \in Pair(pend[w][i].s1, pend[w][i].s2)]
                         ELSE lastGame[p]]
       /\ avail' = Unavailable(people)
       /\ badMatch' = (badMatch \/ \E i \in 1..n : pend[w][i].bad)
       /\ nextGame' = nextGame + n
       /\ LET again == RetryWhileWaiting /\
                       \E s \in SearchIds :
                         sState'[s] = "live" /\ avail'[sOwner[s]]
                         /\ current[sOwner[s]] = s
          IN retry' = IF claim[w] = "retry" THEN again ELSE retry \/ again
       /\ claim' = [claim EXCEPT ![w] = "none"]
       /\ pc' = [pc EXCEPT ![w] = "idle"]
       /\ pend' = [pend EXCEPT ![w] = <<>>]
       /\ done' = [done EXCEPT ![w] = {}]
       /\ IF n > 0 THEN Touch(w) ELSE UNCHANGED dirty
       /\ UNCHANGED <<sOwner, sPool, sAge, current, gone, left, threw,
                      nextSearch, events, cur, budgetVars>>

(* The instance dies mid-delivery: the open transaction rolls back and    *)
(* the claim lapses, so the delivery is redelivered.                       *)
Crash(w) ==
  /\ crashes < MaxCrashes
  /\ pc[w] # "idle"
  /\ Release(w)
  /\ crashes' = crashes + 1
  /\ UNCHANGED <<searchVars, ownerVars, gameVars, historyVars, nextSearch,
                 nextGame, dirty, leaves, withdraws, rematches>>

WorkerStep(w) ==
  \/ \E g \in Pools : Plan(w, g) \/ SkipPool(w, g)
  \/ Write(w)
  \/ DeleteStep(w)
  \/ GameStep(w)
  \/ Commit(w)

Next ==
  \/ \E p \in Players, g \in Pools : Begin(p, g)
  \/ \E s \in SearchIds : Leave(s)
  \/ Tick
  \/ \E g \in GameIds : EndGame(g) \/ Rematch(g)
  \/ \E p \in Players : Withdraw(p)
  \/ \E w \in Workers : Start(w) \/ WorkerStep(w) \/ Crash(w)

Spec == Init /\ [][Next]_vars

FairSpec ==
  /\ Spec
  /\ WF_vars(Tick)
  /\ \A w \in Workers : WF_vars(Start(w)) /\ WF_vars(WorkerStep(w))

WorkerSymmetry == Permutations(Workers)

-----------------------------------------------------------------------------
(* Properties.                                                             *)

TypeOK ==
  /\ sState \in [SearchIds -> {"unused", "live", "left", "matched", "withdrawn"}]
  /\ sAge \in [SearchIds -> 0..MaxRadius]
  /\ current \in [Players -> 0..MaxSearches]
  /\ avail \in [Players -> BOOLEAN]
  /\ gState \in [GameIds -> {"none", "ongoing", "over"}]
  /\ rows \subseteq SearchIds \X GameIds
  /\ pc \in [Workers -> {"idle", "work", "write", "delete", "game"}]
  /\ events \in 0..MaxSearches

(* No person is ever in two unfinished games.                              *)
NoTwoGames == \A p \in Players : Cardinality(Ongoing(p)) <= 1

(* No search is placed in two matches.                                     *)
NoSearchTwice ==
  \A s \in SearchIds : Cardinality({g \in GameIds : <<s, g>> \in rows}) <= 1

(* A search its owner stopped is never matched, before or after the stop. *)
LeftNeverMatched == \A s \in left : \A g \in GameIds : <<s, g>> \notin rows

(* Match creation is all or nothing: a matched row has its game and its   *)
(* search is out of the queue, and a search the formation took out of the *)
(* queue has its match.                                                    *)
MatchAtomic ==
  /\ \A r \in rows :
       /\ ~Live(r[1])
       /\ gState[r[2]] # "none"
       /\ sOwner[r[1]] \in gPeople[r[2]]
  /\ \A s \in SearchIds :
       sState[s] = "matched" => \E g \in GameIds : <<s, g>> \in rows

(* Every created match satisfies pool, people, block and rating rules.    *)
MatchesCompatible == ~badMatch

(* Available exactly when not in an unfinished game (accounts not deleted). *)
AvailabilityTracksGames ==
  \A p \in Players : ~gone[p] => (avail[p] <=> Ongoing(p) = {})

(* The formation consumer never hits acceptGameMatch's assertion, which   *)
(* would fail the delivery for every pool.                                 *)
FormationNeverThrows == ~threw

(* Two waiting searches that are allowed to meet: same pool, two people   *)
(* with no block between them, both current and available.                *)
MayMeet(s1, s2) ==
  /\ s1 < s2
  /\ Live(s1) /\ Live(s2)
  /\ sOwner[s1] # sOwner[s2]
  /\ sPool[s1] = sPool[s2]
  /\ Pair(s1, s2) \notin Blocked
  /\ current[sOwner[s1]] = s1 /\ current[sOwner[s2]] = s2
  /\ avail[sOwner[s1]] /\ avail[sOwner[s2]]

(* Liveness: they do not both stay waiting forever.                        *)
CompatibleEventuallyMatched ==
  \A s1, s2 \in SearchIds : MayMeet(s1, s2) ~> ~(Live(s1) /\ Live(s2))

=============================================================================
