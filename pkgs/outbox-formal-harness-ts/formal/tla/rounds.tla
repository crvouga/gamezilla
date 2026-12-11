------------------------------ MODULE rounds ------------------------------
EXTENDS Integers, FiniteSets, TLC

CONSTANTS PlainEvents, PingConsumers, SlotConsumers, RecurringConsumers, InitSubs,
          Rounds, MaxTime, Window, MaxLag, Period, MaxCrashes, MaxStalls,
          AcquireChecksLease, HolderGuard, WindowFromWatermark, CheckBeforeAdvance,
          Reconcile, SlotKeyed, RefuseSharedRecurring

NONE == "none"

Consumers == PingConsumers \cup SlotConsumers
ConsumersOf(t) == IF t = "ping" THEN PingConsumers ELSE SlotConsumers

SharesRecurringType ==
  RecurringConsumers # {} /\ Cardinality(SlotConsumers) > 1

ASSUME RecurringConsumers \subseteq SlotConsumers
ASSUME InitSubs \subseteq Consumers
ASSUME RefuseSharedRecurring => ~SharesRecurringType

RecIds == RecurringConsumers \X (0..MaxTime)
Events == PlainEvents \cup RecIds
TypeOf(e) == IF e \in PlainEvents THEN "ping" ELSE "slot"
SlotOf(t) == (t \div Period) * Period

VARIABLES clock, state, created, payload, dl, subs,
          holder, free, live, wm, rpc, start, since, ok,
          crashes, stalls, overlap

roundVars == <<holder, free, live, wm, rpc, start, since, ok>>
vars == <<clock, state, created, payload, dl, subs, roundVars, crashes, stalls, overlap>>

TypeOK ==
  /\ clock \in 0..MaxTime
  /\ state \in [Events -> {"none", "open", "committed"}]
  /\ created \in [Events -> 0..MaxTime] /\ payload \in [Events -> 0..MaxTime]
  /\ dl \subseteq Events \X Consumers /\ subs \subseteq Consumers
  /\ holder \in Rounds \cup {NONE} /\ free \in BOOLEAN /\ live \in Rounds \cup {NONE}
  /\ wm \in 0..MaxTime
  /\ rpc \in [Rounds -> {"idle", "sync", "recur", "materialize", "check", "release"}]
  /\ ok \in [Rounds -> BOOLEAN]

Init ==
  /\ clock = 0
  /\ state = [e \in Events |-> "none"]
  /\ created = [e \in Events |-> 0] /\ payload = [e \in Events |-> 0]
  /\ dl = {} /\ subs = InitSubs
  /\ holder = NONE /\ free = TRUE /\ live = NONE /\ wm = 0
  /\ rpc = [r \in Rounds |-> "idle"] /\ start = [r \in Rounds |-> 0]
  /\ since = [r \in Rounds |-> 0] /\ ok = [r \in Rounds |-> FALSE]
  /\ crashes = 0 /\ stalls = 0 /\ overlap = FALSE

Owed(e) == {<<e, c>> : c \in ConsumersOf(TypeOf(e))}
Missing(s) == UNION {Owed(e) \ dl : e \in {x \in Events : state[x] = "committed" /\ created[x] >= s}}

Begin(e) ==
  /\ e \in PlainEvents /\ state[e] = "none"
  /\ state' = [state EXCEPT ![e] = "open"]
  /\ created' = [created EXCEPT ![e] = clock]
  /\ UNCHANGED <<clock, payload, dl, subs, roundVars, crashes, stalls, overlap>>

Commit(e) ==
  /\ state[e] = "open"
  /\ state' = [state EXCEPT ![e] = "committed"]
  /\ \E s \in {subs \cap ConsumersOf(TypeOf(e)), {}} : dl' = dl \cup {<<e, c>> : c \in s}
  /\ UNCHANGED <<clock, created, payload, subs, roundVars, crashes, stalls, overlap>>

Tick ==
  /\ clock < MaxTime
  /\ \A e \in Events : state[e] = "open" => clock + 1 - created[e] <= MaxLag
  /\ clock' = clock + 1
  /\ UNCHANGED <<state, created, payload, dl, subs, roundVars, crashes, stalls, overlap>>

Acquire(r) ==
  /\ rpc[r] = "idle"
  /\ ~AcquireChecksLease \/ free
  /\ overlap' = (overlap \/ (live # NONE /\ live # r /\ rpc[live] # "idle"))
  /\ holder' = r /\ free' = FALSE /\ live' = r
  /\ start' = [start EXCEPT ![r] = clock]
  /\ since' = [since EXCEPT ![r] = (IF WindowFromWatermark THEN wm ELSE clock) - Window]
  /\ rpc' = [rpc EXCEPT ![r] = "sync"]
  /\ UNCHANGED <<clock, state, created, payload, dl, subs, wm, ok, crashes, stalls>>

Sync(r) ==
  /\ rpc[r] = "sync"
  /\ subs' = Consumers
  /\ rpc' = [rpc EXCEPT ![r] = "recur"]
  /\ UNCHANGED <<clock, state, created, payload, dl, holder, free, live, wm, start, since, ok,
                 crashes, stalls, overlap>>

RecId(c) == <<c, IF SlotKeyed THEN SlotOf(clock) ELSE clock>>

Recur(r) ==
  /\ rpc[r] = "recur"
  /\ LET fresh == {RecId(c) : c \in {x \in RecurringConsumers : state[RecId(x)] = "none"}}
     IN /\ state' = [e \in Events |-> IF e \in fresh THEN "committed" ELSE state[e]]
        /\ created' = [e \in Events |-> IF e \in fresh THEN clock ELSE created[e]]
        /\ payload' = [e \in Events |-> IF e \in fresh THEN SlotOf(clock) ELSE payload[e]]
  /\ \E s \in {subs \cap SlotConsumers, {}} :
       dl' = dl \cup {<<RecId(c), x>> : c \in RecurringConsumers, x \in s}
  /\ rpc' = [rpc EXCEPT ![r] = "materialize"]
  /\ UNCHANGED <<clock, subs, holder, free, live, wm, start, since, ok, crashes, stalls, overlap>>

Materialize(r) ==
  /\ rpc[r] = "materialize"
  /\ IF Reconcile /\ Missing(since[r]) # {}
       THEN \E m \in {Missing(since[r])} \cup {{p} : p \in Missing(since[r])} : dl' = dl \cup m
       ELSE UNCHANGED dl
  /\ rpc' = [rpc EXCEPT ![r] = "check"]
  /\ UNCHANGED <<clock, state, created, payload, subs, holder, free, live, wm, start, since, ok,
                 crashes, stalls, overlap>>

Check(r) ==
  /\ rpc[r] = "check"
  /\ ok' = [ok EXCEPT ![r] = ~CheckBeforeAdvance \/ Missing(since[r]) = {}]
  /\ rpc' = [rpc EXCEPT ![r] = "release"]
  /\ UNCHANGED <<clock, state, created, payload, dl, subs, holder, free, live, wm, start, since,
                 crashes, stalls, overlap>>

Forget(r) ==
  /\ rpc' = [rpc EXCEPT ![r] = "idle"]
  /\ start' = [start EXCEPT ![r] = 0]
  /\ since' = [since EXCEPT ![r] = 0]
  /\ ok' = [ok EXCEPT ![r] = FALSE]

Release(r) ==
  /\ rpc[r] = "release"
  /\ IF ~HolderGuard \/ holder = r
       THEN /\ free' = TRUE
            /\ wm' = IF ok[r] THEN start[r] ELSE wm
       ELSE UNCHANGED <<free, wm>>
  /\ live' = IF live = r THEN NONE ELSE live
  /\ Forget(r)
  /\ UNCHANGED <<clock, state, created, payload, dl, subs, holder, crashes, stalls, overlap>>

Crash(r) ==
  /\ rpc[r] # "idle" /\ crashes < MaxCrashes
  /\ crashes' = crashes + 1
  /\ Forget(r)
  /\ UNCHANGED <<clock, state, created, payload, dl, subs, holder, free, live, wm, stalls, overlap>>

Running(r) == r \in Rounds /\ rpc[r] # "idle"

Expire ==
  /\ holder # NONE /\ ~free
  /\ Running(holder) => stalls < MaxStalls
  /\ stalls' = IF Running(holder) THEN stalls + 1 ELSE stalls
  /\ free' = TRUE /\ live' = NONE
  /\ UNCHANGED <<clock, state, created, payload, dl, subs, holder, wm, rpc, start, since, ok,
                 crashes, overlap>>

Step(r) == Acquire(r) \/ Sync(r) \/ Recur(r) \/ Materialize(r) \/ Check(r) \/ Release(r)

Next ==
  \/ \E e \in PlainEvents : Begin(e) \/ Commit(e)
  \/ Tick \/ Expire
  \/ \E r \in Rounds : Step(r) \/ Crash(r)

Spec == Init /\ [][Next]_vars

FairSpec ==
  /\ Spec
  /\ \A r \in Rounds : WF_vars(Step(r))
  /\ \A e \in PlainEvents : WF_vars(Commit(e))
  /\ WF_vars(Expire)

NextSince == (IF WindowFromWatermark THEN wm ELSE clock) - Window

WatermarkSound ==
  /\ \A e \in Events : state[e] = "committed" /\ Owed(e) \ dl # {} => created[e] >= NextSince
  /\ \A e \in Events : state[e] = "open" => created[e] >= NextSince

RoundsExclusive == ~overlap

RecurringOncePerSlot ==
  \A c \in Consumers : \A s \in 0..MaxTime :
    Cardinality({e \in RecIds : state[e] = "committed" /\ payload[e] = s /\ <<e, c>> \in dl}) <= 1

AllMaterialized ==
  \A e \in Events : \A c \in Consumers :
    (state[e] = "committed" /\ c \in ConsumersOf(TypeOf(e))) ~> (<<e, c>> \in dl)

RoundSymmetry == Permutations(Rounds)
=============================================================================
