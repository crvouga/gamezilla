---------------------------- MODULE session ----------------------------
EXTENDS Naturals, FiniteSets, TLC

CONSTANTS
  MaxPly, MaxGames, Timed, Ops, Mal, MaxAttack, Leavers, MaxNet,
  MaxFaults, Faults,
  TurnGuard, PlyGuard, GameIdGuard, StatusRefusal, MoveStatusCheck,
  ExpireFirst, ExpireStatusCheck, WakeGuard, TimeCheck, ClaimAwayGuard,
  CancelGuard, RematchGuard, AvailGuard, RecoverEffects

VARIABLES
  g, late, avail, away, up, eff, sched, early, wq, net, fc, att,
  viol, done, finished

server == <<g, late, avail, eff, sched, early, wq>>
ghost == <<viol, done, finished>>
vars == <<g, late, avail, away, up, eff, sched, early, wq, net, fc, att, viol, done, finished>>

Players == {"w", "b"}
Creator == "w"
Other(p) == IF p = "w" THEN "b" ELSE "w"
Owner(gid, k) == IF (k + gid) % 2 = 1 THEN "w" ELSE "b"
Terminal == {"completed", "cancelled"}
Statuses == {"configuring", "active"} \cup Terminal
Outcomes == {"", "mate", "resign", "time", "away", "cancelled"}
Gids == 1..MaxGames
Plies == 0..MaxPly
NoWake == [gid |-> 0, ply |-> 0]
NoEff == [pending |-> FALSE, w |-> NoWake]
FaultOK(k) == fc < MaxFaults /\ k \in Faults

ClockOf(st, av) ==
  IF Timed /\ st.status = "active" /\ av THEN [gid |-> st.gid, ply |-> st.ply] ELSE NoWake

Expirable(st, lt) == (~ExpireStatusCheck \/ st.status = "active") /\ Timed /\ lt

Finished(st, o) ==
  [st EXCEPT !.status = IF o = "cancelled" THEN "cancelled" ELSE "completed", !.outcome = o]

Broken(checks) == {name \in DOMAIN checks : ~checks[name]}

FinishChecks(o, by) ==
  [FinishOnce |-> g.gid \notin finished /\ g.status \notin Terminal,
   TimeoutOnlyWhenLate |-> o = "time" => late,
   ClaimOnlyWhenAway |-> o = "away" => away[Other(by)] = "long",
   CancelOnlyAllowed |-> o = "cancelled" => by = Creator \/ g.ply < 2]

MoveChecks(c) ==
  [MoveByOwner |-> c.from = Owner(g.gid, g.ply),
   MoveAppliedWhereIntended |-> c.gid = g.gid /\ c.ply = g.ply,
   MoveAppliedOnce |-> <<c.from, c.gid, c.ply>> \notin done,
   MovesOnlyWhileActive |-> g.status = "active",
   NoMoveAfterTimeUp |-> ~late,
   MovesNeedAvailability |-> avail]

Init ==
  /\ g = [gid |-> 1, status |-> "configuring", ply |-> 0, outcome |-> ""]
  /\ late = FALSE
  /\ avail = TRUE
  /\ away = [p \in Players |-> "here"]
  /\ up = TRUE
  /\ eff = NoEff
  /\ sched = NoWake
  /\ early = FALSE
  /\ wq = {}
  /\ net = {}
  /\ fc = 0
  /\ att = 0
  /\ viol = {}
  /\ done = {}
  /\ finished = {}

Cmd(op, p, gid, k) == [op |-> op, from |-> p, gid |-> gid, ply |-> k]

HonestCmds(p) ==
  { c \in {Cmd(op, p, g.gid, k) : op \in Ops, k \in {0, g.ply}} :
      CASE c.op = "start" -> p = Creator /\ g.status = "configuring" /\ c.ply = 0
        [] c.op = "move" -> g.status = "active" /\ Owner(g.gid, g.ply) = p /\ c.ply = g.ply
        [] c.op = "resign" -> g.status = "active" /\ c.ply = 0
        [] c.op = "claim" -> g.status = "active" /\ away[Other(p)] = "long" /\ c.ply = 0
        [] c.op = "cancel" -> c.ply = 0 /\ (IF p = Creator THEN g.status \notin Terminal
                                           ELSE g.status = "active" /\ g.ply < 2)
        [] c.op = "rematch" -> p = Creator /\ g.status \in Terminal /\ g.gid < MaxGames /\ c.ply = 0 }

SendCmd(p, c) ==
  /\ away[p] = "here"
  /\ Cardinality(net) < MaxNet
  /\ c \notin net
  /\ net' = net \cup {c}
  /\ UNCHANGED <<g, late, avail, away, up, eff, sched, early, wq, fc, att, viol, done, finished>>

Send(p) == \E c \in HonestCmds(p) : SendCmd(p, c)

MalSend(p) ==
  /\ p \in Mal
  /\ att < MaxAttack
  /\ \E op \in Ops, gid \in Gids, k \in 0..(MaxPly - 1) :
       /\ away[p] = "here"
       /\ Cardinality(net) < MaxNet
       /\ Cmd(op, p, gid, k) \notin net
       /\ net' = net \cup {Cmd(op, p, gid, k)}
  /\ att' = att + 1
  /\ UNCHANGED <<g, late, avail, away, up, eff, sched, early, wq, fc, viol, done, finished>>

Refusal(c) ==
  \/ GameIdGuard /\ c.gid # g.gid
  \/ c.op \in {"start", "rematch"} /\ c.from # Creator
  \/ c.op = "cancel" /\ c.from # Creator /\ CancelGuard /\ ~(g.status = "active" /\ g.ply < 2)
  \/ c.op = "rematch" /\ RematchGuard /\ g.status \notin Terminal
  \/ c.op = "rematch" /\ g.gid >= MaxGames
  \/ c.op # "rematch" /\ StatusRefusal /\ g.status \in Terminal
  \/ c.op \in {"move", "resign", "claim"} /\ StatusRefusal /\ g.status # "active"
  \/ c.op = "start" /\ g.status # "configuring"
  \/ c.op = "claim" /\ ClaimAwayGuard /\ away[Other(c.from)] # "long"
  \/ c.op = "move" /\ TurnGuard /\ c.from # Owner(g.gid, g.ply)
  \/ c.op = "move" /\ PlyGuard /\ c.ply # g.ply
  \/ c.op = "move" /\ MoveStatusCheck /\ g.status # "active"
  \/ c.op = "move" /\ g.ply >= MaxPly

Commit(ng, nl, nav) ==
  /\ g' = ng
  /\ late' = nl
  /\ eff' = [pending |-> TRUE, w |-> ClockOf(ng, nav)]

Finish(o, by, nl) ==
  /\ Commit(Finished(g, o), nl, avail)
  /\ viol' = viol \cup Broken(FinishChecks(o, by))
  /\ finished' = finished \cup {g.gid}
  /\ UNCHANGED done

Unchanged == Commit(g, late, avail) /\ UNCHANGED ghost

Decide(c) ==
  CASE c.op = "start" ->
         /\ Commit([g EXCEPT !.status = "active"], FALSE, avail)
         /\ UNCHANGED ghost
    [] c.op = "move" ->
         LET moved == [g EXCEPT !.ply = g.ply + 1]
             vs == viol \cup Broken(MoveChecks(c))
         IN
         /\ done' = done \cup {<<c.from, c.gid, c.ply>>}
         /\ IF g.ply + 1 = MaxPly
            THEN /\ Commit(Finished(moved, "mate"), FALSE, avail)
                 /\ viol' = vs \cup Broken(FinishChecks("mate", c.from))
                 /\ finished' = finished \cup {g.gid}
            ELSE /\ Commit(moved, FALSE, avail)
                 /\ viol' = vs
                 /\ UNCHANGED finished
    [] c.op = "rematch" ->
         /\ Commit([gid |-> g.gid + 1, status |-> "configuring", ply |-> 0, outcome |-> ""], FALSE, avail)
         /\ viol' = IF g.status \in Terminal THEN viol ELSE viol \cup {"ReplacedOnlyWhenFinished"}
         /\ UNCHANGED <<done, finished>>
    [] c.op = "resign" -> Finish("resign", c.from, late)
    [] c.op = "claim" -> Finish("away", c.from, late)
    [] c.op = "cancel" -> Finish("cancelled", c.from, late)

ServerCmd(c, keep) ==
  /\ c \in net
  /\ up
  /\ ~eff.pending
  /\ IF keep THEN FaultOK("retry") /\ fc' = fc + 1 /\ UNCHANGED net
     ELSE net' = net \ {c} /\ UNCHANGED fc
  /\ IF AvailGuard /\ ~avail THEN UNCHANGED <<g, late, eff, viol, done, finished>>
     ELSE IF ExpireFirst /\ Expirable(g, late) THEN Finish("time", Owner(g.gid, g.ply), late)
     ELSE IF Refusal(c) THEN UNCHANGED <<g, late, eff, viol, done, finished>>
     ELSE Decide(c)
  /\ UNCHANGED <<avail, away, up, sched, early, wq, att>>

CurrentWake(w) == w.gid = g.gid /\ w.ply = g.ply /\ g.status = "active"

Fire ==
  /\ up
  /\ sched # NoWake
  /\ sched \notin wq
  /\ (~CurrentWake(sched) \/ late \/ early)
  /\ wq' = wq \cup {sched}
  /\ UNCHANGED <<g, late, avail, away, up, eff, sched, early, net, fc, att, viol, done, finished>>

ServerWake(w) ==
  /\ w \in wq
  /\ up
  /\ ~eff.pending
  /\ wq' = wq \ {w}
  /\ IF ~avail THEN Unchanged
     ELSE IF WakeGuard /\ ~CurrentWake(w) THEN Unchanged
     ELSE IF Expirable(g, ~TimeCheck \/ late) THEN Finish("time", Owner(g.gid, g.ply), late)
     ELSE Unchanged
  /\ UNCHANGED <<avail, away, up, sched, early, net, fc, att>>

ApplyEffects ==
  /\ up
  /\ eff.pending
  /\ sched' = eff.w
  /\ eff' = NoEff
  /\ early' = FALSE
  /\ UNCHANGED <<g, late, avail, away, up, wq, net, fc, att, viol, done, finished>>

Tick ==
  /\ Timed
  /\ g.status = "active"
  /\ avail
  /\ ~late
  /\ late' = TRUE
  /\ UNCHANGED <<g, avail, away, up, eff, sched, early, wq, net, fc, att, viol, done, finished>>

HostLeave ==
  /\ up
  /\ ~eff.pending
  /\ avail
  /\ FaultOK("host")
  /\ fc' = fc + 1
  /\ avail' = FALSE
  /\ IF g.status = "active" /\ Expirable(g, late)
     THEN /\ Commit(Finished(g, "time"), late, FALSE)
          /\ viol' = viol \cup Broken(FinishChecks("time", Owner(g.gid, g.ply)))
          /\ finished' = finished \cup {g.gid}
          /\ UNCHANGED done
     ELSE Commit(g, late, FALSE) /\ UNCHANGED ghost
  /\ UNCHANGED <<away, up, sched, early, wq, net, att>>

HostReturn ==
  /\ up
  /\ ~eff.pending
  /\ ~avail
  /\ avail' = TRUE
  /\ Commit(g, IF g.status = "active" THEN FALSE ELSE late, TRUE)
  /\ UNCHANGED <<away, up, sched, early, wq, net, fc, att, viol, done, finished>>

Crash ==
  /\ up
  /\ FaultOK("crash")
  /\ fc' = fc + 1
  /\ up' = FALSE
  /\ early' = (early \/ eff.pending)
  /\ eff' = NoEff
  /\ wq' = {}
  /\ UNCHANGED <<g, late, avail, away, sched, net, att, viol, done, finished>>

Hydrate ==
  /\ ~up
  /\ up' = TRUE
  /\ IF RecoverEffects
     THEN sched' = ClockOf(g, avail) /\ early' = FALSE
     ELSE UNCHANGED <<sched, early>>
  /\ UNCHANGED <<g, late, avail, away, eff, wq, net, fc, att, viol, done, finished>>

Leave(p) ==
  /\ p \in Leavers
  /\ away[p] = "here"
  /\ FaultOK("away")
  /\ fc' = fc + 1
  /\ away' = [away EXCEPT ![p] = "away"]
  /\ UNCHANGED <<g, late, avail, up, eff, sched, early, wq, net, att, viol, done, finished>>

StayAway(p) ==
  /\ away[p] = "away"
  /\ away' = [away EXCEPT ![p] = "long"]
  /\ UNCHANGED <<g, late, avail, up, eff, sched, early, wq, net, fc, att, viol, done, finished>>

Return(p) ==
  /\ away[p] # "here"
  /\ away' = [away EXCEPT ![p] = "here"]
  /\ UNCHANGED <<g, late, avail, up, eff, sched, early, wq, net, fc, att, viol, done, finished>>

Next ==
  \/ \E p \in Players : Send(p) \/ MalSend(p) \/ Leave(p) \/ StayAway(p) \/ Return(p)
  \/ \E c \in net : ServerCmd(c, FALSE) \/ ServerCmd(c, TRUE)
  \/ \E w \in wq : ServerWake(w)
  \/ Fire \/ ApplyEffects \/ Tick \/ HostLeave \/ HostReturn \/ Crash \/ Hydrate

SendMove(p) == \E c \in HonestCmds(p) : c.op = "move" /\ SendCmd(p, c)

SendClaim(p) == \E c \in HonestCmds(p) : c.op = "claim" /\ SendCmd(p, c)

ServerFairness ==
  /\ WF_vars(\E c \in net : ServerCmd(c, FALSE))
  /\ WF_vars(\E w \in wq : ServerWake(w))
  /\ WF_vars(Fire)
  /\ WF_vars(ApplyEffects)
  /\ WF_vars(Hydrate)
  /\ WF_vars(HostReturn)
  /\ WF_vars(Tick)
  /\ \A p \in Players : WF_vars(StayAway(p))

PlayerFairness ==
  /\ \A p \in Players : WF_vars(SendMove(p))
  /\ \A p \in Players : WF_vars(SendClaim(p))

Spec == Init /\ [][Next]_vars /\ ServerFairness
SpecPlayers == Init /\ [][Next]_vars /\ ServerFairness /\ PlayerFairness
SpecNoFair == Init /\ [][Next]_vars

TypeOK ==
  /\ g.gid \in Gids
  /\ g.status \in Statuses
  /\ g.ply \in Plies
  /\ g.outcome \in Outcomes
  /\ late \in BOOLEAN
  /\ avail \in BOOLEAN
  /\ away \in [Players -> {"here", "away", "long"}]
  /\ fc \in 0..MaxFaults
  /\ att \in 0..MaxAttack
  /\ Cardinality(net) <= MaxNet

MoveByOwner == "MoveByOwner" \notin viol
MoveAppliedWhereIntended == "MoveAppliedWhereIntended" \notin viol
MoveAppliedOnce == "MoveAppliedOnce" \notin viol
MovesOnlyWhileActive == "MovesOnlyWhileActive" \notin viol
NoMoveAfterTimeUp == "NoMoveAfterTimeUp" \notin viol
MovesNeedAvailability == "MovesNeedAvailability" \notin viol
FinishOnce == "FinishOnce" \notin viol
TimeoutOnlyWhenLate == "TimeoutOnlyWhenLate" \notin viol
ClaimOnlyWhenAway == "ClaimOnlyWhenAway" \notin viol
CancelOnlyAllowed == "CancelOnlyAllowed" \notin viol
ReplacedOnlyWhenFinished == "ReplacedOnlyWhenFinished" \notin viol

MovesInOrder ==
  /\ \A x \in Gids, k \in Plies, p \in Players :
       <<p, x, k>> \in done => /\ x <= g.gid
                              /\ (x = g.gid => k < g.ply)
                              /\ \A j \in 0..(k - 1) : \E q \in Players : <<q, x, j>> \in done

ResultStable ==
  /\ (g.gid \in finished) = (g.status \in Terminal)
  /\ (g.status \in Terminal) = (g.outcome # "")

ScheduleMatchesSession ==
  (up /\ ~eff.pending /\ ~early) => sched = ClockOf(g, avail)

Progress ==
  \A x \in Gids, k \in Plies :
    (g.gid = x /\ g.status = "active" /\ g.ply = k)
      ~> ~(g.gid = x /\ g.status = "active" /\ g.ply = k)

=============================================================================
