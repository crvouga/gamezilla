------------------------------ MODULE reconcile ------------------------------
EXTENDS Naturals, FiniteSets, TLC

CONSTANTS Owned, Foreign, Procs, InitDesired, Window,
          MaxUses, MaxResets, MaxCrashes, MaxStalls, MaxDeploys, MaxBuilds,
          HoldUsage, OwnedOnly, CoverNeedsKeeper, RefreshOnReset, DetectEpoch,
          IndexResetMovesEpoch, RecheckAtDrop, UseLease, Fence, BuildGuard, ClearFirst

Idx == Owned \cup Foreign
Covers == {p \in Owned \X Owned : p[1] # p[2]}
NONE == "none"

VARIABLES present, valid, building, desired, deprecated, age, base, scans, used,
          epoch, baseEpoch, phase, todo, builds, want, inflight, lease,
          uses, resets, crashes, stalls, deploys, ev

vars == <<present, valid, building, desired, deprecated, age, base, scans, used,
          epoch, baseEpoch, phase, todo, builds, want, inflight, lease,
          uses, resets, crashes, stalls, deploys, ev>>

usageVars == <<age, base, used, baseEpoch>>
runVars == <<phase, todo, builds, want, inflight>>
budgetVars == <<uses, resets, crashes, stalls, deploys>>

Act(k, i, w) == [kind |-> k, idx |-> i, why |-> w]
NoEv == [kind |-> "none", idx |-> NONE, why |-> "none", quiet |-> TRUE, covered |-> TRUE,
         wanted |-> TRUE, building |-> FALSE, dup |-> FALSE]

TypeOK ==
  /\ present \subseteq Idx /\ valid \subseteq present /\ building \subseteq present
  /\ valid \cap building = {}
  /\ desired \subseteq Owned /\ deprecated \subseteq Idx
  /\ age \in [Idx -> 0..Window] /\ base \in [Idx -> 0..MaxUses]
  /\ scans \in [Idx -> 0..MaxUses] /\ used \in [Idx -> BOOLEAN]
  /\ epoch \in 0..MaxResets /\ baseEpoch \in [Idx -> 0..MaxResets]
  /\ phase \in [Procs -> {"idle", "run"}] /\ builds \in [Procs -> 0..MaxBuilds]
  /\ want \in [Procs -> SUBSET Owned] /\ inflight \in [Procs -> Idx \cup {NONE}]
  /\ lease \in Procs \cup {NONE}

Init ==
  /\ present = Foreign /\ valid = Foreign /\ building = {}
  /\ desired = InitDesired /\ deprecated = {}
  /\ age = [i \in Idx |-> 0] /\ base = [i \in Idx |-> 0]
  /\ scans = [i \in Idx |-> 0] /\ used = [i \in Idx |-> FALSE]
  /\ epoch = 0 /\ baseEpoch = [i \in Idx |-> 0]
  /\ phase = [p \in Procs |-> "idle"] /\ todo = [p \in Procs |-> {}]
  /\ builds = [p \in Procs |-> 0] /\ want = [p \in Procs |-> InitDesired]
  /\ inflight = [p \in Procs |-> NONE] /\ lease = NONE
  /\ uses = 0 /\ resets = 0 /\ crashes = 0 /\ stalls = 0 /\ deploys = 0
  /\ ev = NoEv

Keeper(j, w) == j \in Foreign \/ j \in w \/ ~CoverNeedsKeeper

CoveredBy(i, w, pres, val) ==
  \E j \in Idx \ {i} : <<j, i>> \in Covers /\ j \in pres /\ j \in val /\ Keeper(j, w)

Managed == IF OwnedOnly THEN Owned ELSE Idx

Changed(i) ==
  \/ DetectEpoch /\ epoch # baseEpoch[i]
  \/ IF RefreshOnReset THEN scans[i] # base[i] ELSE scans[i] > base[i]

QuietAt(i, bs, be) ==
  /\ ~HoldUsage \/ scans[i] = bs[i]
  /\ ~HoldUsage \/ ~DetectEpoch \/ epoch = be[i]

Refresh(i, w) ==
  HoldUsage /\ i \in deprecated /\ ~CoveredBy(i, w, present, valid) /\ Changed(i)

Retiring(w) == (Managed \cap present) \ w

PlanActs(w, ag, bs, be) ==
  { Act("repair", i, "none") : i \in w \cap (present \ valid) }
  \cup { Act("create", i, "none") : i \in w \ present }
  \cup { Act("clear", i, "none") : i \in w \cap deprecated }
  \cup { Act("drop", i, "cover") :
           i \in {x \in Retiring(w) : CoveredBy(x, w, present, valid)} }
  \cup { Act("deprecate", i, "none") :
           i \in {x \in Retiring(w) \ deprecated : ~CoveredBy(x, w, present, valid)} }
  \cup { Act("drop", i, "retire") :
           i \in {x \in Retiring(w) \cap deprecated :
                    ~CoveredBy(x, w, present, valid) /\ ag[x] = Window /\ QuietAt(x, bs, be)} }

Holds(p) == ~UseLease \/ lease = p

Plan(p) ==
  /\ phase[p] = "idle" /\ inflight[p] = NONE
  /\ ~UseLease \/ lease \in {NONE, p}
  /\ LET w == desired
         r == {i \in Idx : Refresh(i, w)}
         ag == [i \in Idx |-> IF i \in r THEN 0 ELSE age[i]]
         bs == [i \in Idx |-> IF i \in r THEN scans[i] ELSE base[i]]
         be == [i \in Idx |-> IF i \in r THEN epoch ELSE baseEpoch[i]]
         acts == PlanActs(w, ag, bs, be)
     IN /\ age' = ag /\ base' = bs /\ baseEpoch' = be
        /\ used' = [i \in Idx |-> IF i \in r THEN FALSE ELSE used[i]]
        /\ todo' = [todo EXCEPT ![p] = acts]
        /\ phase' = [phase EXCEPT ![p] = IF acts = {} THEN "idle" ELSE "run"]
        /\ want' = [want EXCEPT ![p] = w]
        /\ lease' = IF ~UseLease THEN lease ELSE IF acts = {} THEN NONE ELSE p
  /\ builds' = [builds EXCEPT ![p] = 0] /\ ev' = NoEv
  /\ UNCHANGED <<present, valid, building, desired, deprecated, scans, epoch, inflight, budgetVars>>

Finish(p) ==
  /\ phase[p] = "run" /\ todo[p] = {} /\ inflight[p] = NONE
  /\ phase' = [phase EXCEPT ![p] = "idle"]
  /\ lease' = IF UseLease /\ lease = p THEN NONE ELSE lease
  /\ ev' = NoEv
  /\ UNCHANGED <<present, valid, building, desired, deprecated, scans, epoch,
                 todo, builds, want, inflight, usageVars, budgetVars>>

Take(p, a) == todo' = [todo EXCEPT ![p] = todo[p] \ {a}]

Record(p, a, quiet, cov, bld, dup) ==
  ev' = [kind |-> a.kind, idx |-> a.idx, why |-> a.why, quiet |-> quiet, covered |-> cov,
         wanted |-> a.idx \in want[p], building |-> bld, dup |-> dup]

StartBuild(p, a) ==
  /\ a.kind \in {"create", "repair"}
  /\ ~ClearFirst \/ \A x \in todo[p] : x.kind # "clear"
  /\ Take(p, a)
  /\ IF builds[p] >= MaxBuilds \/ (BuildGuard /\ a.idx \in building)
       THEN /\ ev' = NoEv
            /\ UNCHANGED <<present, valid, building, builds, inflight, scans>>
       ELSE /\ present' = present \cup {a.idx} /\ valid' = valid \ {a.idx}
            /\ building' = building \cup {a.idx}
            /\ scans' = [scans EXCEPT ![a.idx] = 0]
            /\ builds' = [builds EXCEPT ![p] = builds[p] + 1]
            /\ inflight' = [inflight EXCEPT ![p] = a.idx]
            /\ Record(p, a, TRUE, TRUE, a.idx \in building,
                      a.kind = "create" /\ a.idx \in present)
  /\ UNCHANGED <<desired, deprecated, epoch, phase, want, lease, usageVars, budgetVars>>

DropSafe(p, a) ==
  /\ a.idx \in present
  /\ IF a.why = "cover"
       THEN CoveredBy(a.idx, want[p], present, valid)
       ELSE /\ a.idx \in deprecated /\ ~CoveredBy(a.idx, want[p], present, valid)
            /\ age[a.idx] = Window /\ QuietAt(a.idx, base, baseEpoch)

Cancel(p, a) ==
  /\ ev' = NoEv
  /\ IF Refresh(a.idx, want[p])
       THEN /\ age' = [age EXCEPT ![a.idx] = 0]
            /\ base' = [base EXCEPT ![a.idx] = scans[a.idx]]
            /\ baseEpoch' = [baseEpoch EXCEPT ![a.idx] = epoch]
            /\ used' = [used EXCEPT ![a.idx] = FALSE]
       ELSE UNCHANGED usageVars
  /\ UNCHANGED <<present, valid, building, deprecated, scans, inflight>>

Drop(p, a) ==
  /\ a.kind = "drop"
  /\ Take(p, a)
  /\ IF RecheckAtDrop /\ ~DropSafe(p, a)
       THEN Cancel(p, a)
       ELSE /\ present' = present \ {a.idx} /\ valid' = valid \ {a.idx}
            /\ building' = building \ {a.idx}
            /\ deprecated' = deprecated \ {a.idx}
            /\ inflight' = [q \in Procs |-> IF inflight[q] = a.idx THEN NONE ELSE inflight[q]]
            /\ age' = [age EXCEPT ![a.idx] = 0] /\ used' = [used EXCEPT ![a.idx] = FALSE]
            /\ scans' = [scans EXCEPT ![a.idx] = 0] /\ base' = [base EXCEPT ![a.idx] = 0]
            /\ UNCHANGED baseEpoch
            /\ Record(p, a, ~used[a.idx],
                      a.why # "cover" \/ CoveredBy(a.idx, want[p], present \ {a.idx}, valid \ {a.idx}),
                      FALSE, FALSE)
  /\ UNCHANGED <<desired, epoch, phase, builds, want, lease, budgetVars>>

Meta(p, a) ==
  /\ a.kind \in {"clear", "deprecate"}
  /\ Take(p, a)
  /\ IF a.kind = "clear"
       THEN deprecated' = deprecated \ {a.idx}
       ELSE deprecated' = deprecated \cup {a.idx}
  /\ age' = [age EXCEPT ![a.idx] = 0] /\ base' = [base EXCEPT ![a.idx] = scans[a.idx]]
  /\ used' = [used EXCEPT ![a.idx] = FALSE]
  /\ baseEpoch' = [baseEpoch EXCEPT ![a.idx] = epoch]
  /\ Record(p, a, TRUE, TRUE, FALSE, FALSE)
  /\ UNCHANGED <<present, valid, building, desired, scans, epoch, phase, builds, want,
                 inflight, lease, budgetVars>>

Exec(p) ==
  /\ phase[p] = "run" /\ inflight[p] = NONE
  /\ ~Fence \/ Holds(p)
  /\ \E a \in todo[p] : StartBuild(p, a) \/ Drop(p, a) \/ Meta(p, a)

BuildDone(i) ==
  /\ i \in building
  /\ valid' = valid \cup {i} /\ building' = building \ {i}
  /\ inflight' = [q \in Procs |-> IF inflight[q] = i THEN NONE ELSE inflight[q]]
  /\ ev' = NoEv
  /\ UNCHANGED <<present, desired, deprecated, scans, epoch, phase, todo, builds, want,
                 lease, usageVars, budgetVars>>

OrphanFails(i) ==
  /\ i \in building /\ \A q \in Procs : inflight[q] # i
  /\ building' = building \ {i} /\ ev' = NoEv
  /\ UNCHANGED <<present, valid, desired, deprecated, scans, epoch, runVars, lease,
                 usageVars, budgetVars>>

Crash(p) ==
  /\ phase[p] = "run" /\ crashes < MaxCrashes
  /\ crashes' = crashes + 1
  /\ phase' = [phase EXCEPT ![p] = "idle"] /\ todo' = [todo EXCEPT ![p] = {}]
  /\ inflight' = [inflight EXCEPT ![p] = NONE] /\ ev' = NoEv
  /\ UNCHANGED <<present, valid, building, desired, deprecated, scans, epoch, builds, want,
                 lease, usageVars, uses, resets, stalls, deploys>>

LeaseExpires ==
  /\ UseLease /\ lease # NONE
  /\ IF phase[lease] = "idle" THEN UNCHANGED stalls ELSE stalls < MaxStalls /\ stalls' = stalls + 1
  /\ lease' = NONE /\ ev' = NoEv
  /\ UNCHANGED <<present, valid, building, desired, deprecated, scans, epoch, runVars,
                 usageVars, uses, resets, crashes, deploys>>

Fenced(p) ==
  /\ Fence /\ phase[p] = "run" /\ inflight[p] = NONE /\ ~Holds(p)
  /\ phase' = [phase EXCEPT ![p] = "idle"] /\ todo' = [todo EXCEPT ![p] = {}]
  /\ ev' = NoEv
  /\ UNCHANGED <<present, valid, building, desired, deprecated, scans, epoch, builds, want,
                 inflight, lease, usageVars, budgetVars>>

Use(i) ==
  /\ i \in valid /\ uses < MaxUses
  /\ scans' = [scans EXCEPT ![i] = scans[i] + 1]
  /\ used' = [used EXCEPT ![i] = TRUE]
  /\ uses' = uses + 1 /\ ev' = NoEv
  /\ UNCHANGED <<present, valid, building, desired, deprecated, age, base, baseEpoch, epoch,
                 runVars, lease, resets, crashes, stalls, deploys>>

ResetIndex(i) ==
  /\ resets < MaxResets
  /\ scans' = [scans EXCEPT ![i] = 0] /\ resets' = resets + 1 /\ ev' = NoEv
  /\ epoch' = IF IndexResetMovesEpoch THEN epoch + 1 ELSE epoch
  /\ UNCHANGED <<present, valid, building, desired, deprecated, runVars, lease, usageVars,
                 uses, crashes, stalls, deploys>>

Tick ==
  /\ age' = [i \in Idx |-> IF i \in deprecated /\ age[i] < Window THEN age[i] + 1 ELSE age[i]]
  /\ age' # age /\ ev' = NoEv
  /\ UNCHANGED <<present, valid, building, desired, deprecated, base, scans, used, epoch,
                 baseEpoch, runVars, lease, budgetVars>>

Deploy ==
  /\ deploys < MaxDeploys
  /\ \E d \in SUBSET Owned : desired' = d /\ d # desired
  /\ deploys' = deploys + 1 /\ ev' = NoEv
  /\ UNCHANGED <<present, valid, building, deprecated, scans, epoch, runVars, lease,
                 usageVars, uses, resets, crashes, stalls>>

Reconcile(p) == Plan(p) \/ Exec(p) \/ Finish(p) \/ Fenced(p)

Next ==
  \/ \E p \in Procs : Reconcile(p) \/ Crash(p)
  \/ \E i \in Idx : BuildDone(i) \/ OrphanFails(i) \/ Use(i) \/ ResetIndex(i)
  \/ LeaseExpires \/ Tick \/ Deploy

Spec == Init /\ [][Next]_vars

ProcSymmetry == Permutations(Procs)

FairSpec ==
  /\ Spec
  /\ \A p \in Procs : WF_vars(Reconcile(p))
  /\ \A i \in Idx : WF_vars(BuildDone(i))
  /\ WF_vars(LeaseExpires) /\ WF_vars(Tick)

ForeignUntouched == Foreign \subseteq valid

RetireOnlyWhenQuiet == (ev.kind = "drop" /\ ev.why = "retire") => ev.quiet

CoverDropKeepsCoverer == (ev.kind = "drop" /\ ev.why = "cover") => ev.covered

WantedNeverDropped == ev.kind = "drop" => ~ev.wanted

OnlyWantedBuilt == ev.kind \in {"create", "repair"} => ev.wanted

RepairNeverInterruptsBuild == ev.kind = "repair" => ~ev.building

NoDuplicateBuild == ev.kind = "create" => ~ev.dup

BuildsBounded == \A p \in Procs : builds[p] <= MaxBuilds

Converges ==
  <>[](present \cap Owned = desired /\ desired \subseteq valid /\ deprecated = {})

=============================================================================
