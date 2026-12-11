---- MODULE reconcile ----
EXTENDS Naturals, FiniteSets

CONSTANTS Reconcilers, Versions, Cols, Rows, Decl, Build, ClientVersions,
          MaxCrashes, ReadUnderLock, DeployGuard, AllowDrop, NoOne,
          LockTimeout, MaxStall, MaxLongTx

ASSUME /\ Versions \subseteq Nat
       /\ Decl \in [Versions -> SUBSET Cols]
       /\ Build \in [Reconcilers -> Versions]
       /\ ClientVersions \subseteq Versions
       /\ MaxStall \in Nat
       /\ \A v, w \in Versions : v <= w => Decl[v] \subseteq Decl[w]

MinVersion == CHOOSE v \in Versions : \A w \in Versions : v <= w

VARIABLES cols, cells, acked, lock, phase, snap, plan, staged, crashes,
          deployed, applyCount, queue, clientCols,
          longTx, waiting, stall, longTxs, everDeployed

lockVars == <<longTx, waiting, stall, longTxs, everDeployed>>

vars == <<cols, cells, acked, lock, phase, snap, plan, staged, crashes,
          deployed, applyCount, queue, clientCols,
          longTx, waiting, stall, longTxs, everDeployed>>

Phases == {"idle", "locked", "read", "readLocked", "planned", "applying",
           "commitSent", "done", "rejected"}

Init ==
  /\ cols = Decl[MinVersion]
  /\ cells = {}
  /\ acked = {}
  /\ lock = NoOne
  /\ phase = [r \in Reconcilers |-> "idle"]
  /\ snap = [r \in Reconcilers |-> {}]
  /\ plan = [r \in Reconcilers |-> {}]
  /\ staged = [r \in Reconcilers |-> {}]
  /\ crashes = 0
  /\ deployed = {MinVersion}
  /\ applyCount = [c \in Cols |-> 0]
  /\ queue = {}
  /\ clientCols = [v \in ClientVersions |-> {}]
  /\ longTx = FALSE
  /\ waiting = {}
  /\ stall = 0
  /\ longTxs = 0
  /\ everDeployed = {MinVersion}

Release(r) == lock' = IF lock = r THEN NoOne ELSE lock

Acquire(r) ==
  /\ lock = NoOne
  /\ \/ /\ ReadUnderLock /\ phase[r] = "idle"
        /\ phase' = [phase EXCEPT ![r] = "locked"]
     \/ /\ ~ReadUnderLock /\ phase[r] = "read"
        /\ phase' = [phase EXCEPT ![r] = "readLocked"]
  /\ lock' = r
  /\ UNCHANGED <<cols, cells, acked, snap, plan, staged, crashes, deployed,
                 applyCount, queue, clientCols>>
  /\ UNCHANGED lockVars

Read(r) ==
  /\ \/ /\ ReadUnderLock /\ phase[r] = "locked" /\ lock = r
        /\ phase' = [phase EXCEPT ![r] = "read"]
     \/ /\ ~ReadUnderLock /\ phase[r] = "idle"
        /\ phase' = [phase EXCEPT ![r] = "read"]
  /\ snap' = [snap EXCEPT ![r] = cols]
  /\ UNCHANGED <<cols, cells, acked, lock, plan, staged, crashes, deployed,
                 applyCount, queue, clientCols>>
  /\ UNCHANGED lockVars

PlanStep(r) ==
  /\ \/ phase[r] = "read" /\ ReadUnderLock
     \/ phase[r] = "readLocked" /\ ~ReadUnderLock
  /\ IF snap[r] \subseteq Decl[Build[r]]
        THEN /\ plan' = [plan EXCEPT ![r] = Decl[Build[r]] \ snap[r]]
             /\ phase' = [phase EXCEPT ![r] = "planned"]
             /\ lock' = lock
        ELSE /\ plan' = plan
             /\ phase' = [phase EXCEPT ![r] = "rejected"]
             /\ Release(r)
  /\ UNCHANGED <<cols, cells, acked, snap, staged, crashes, deployed,
                 applyCount, queue, clientCols>>
  /\ UNCHANGED lockVars

Unwait(r) ==
  /\ waiting' = waiting \ {r}
  /\ stall' = IF waiting \ {r} = {} THEN 0 ELSE stall
  /\ UNCHANGED <<longTx, longTxs, everDeployed>>

Abort(r) ==
  /\ staged' = [staged EXCEPT ![r] = {}]
  /\ plan' = [plan EXCEPT ![r] = {}]
  /\ phase' = [phase EXCEPT ![r] = "idle"]
  /\ Release(r)
  /\ Unwait(r)
  /\ UNCHANGED <<cols, cells, acked, snap, crashes, deployed, applyCount,
                 queue, clientCols>>

WaitLock(r) ==
  /\ phase[r] \in {"planned", "applying"}
  /\ plan[r] \ staged[r] # {}
  /\ longTx
  /\ r \notin waiting
  /\ waiting' = waiting \cup {r}
  /\ UNCHANGED <<cols, cells, acked, lock, phase, snap, plan, staged, crashes,
                 deployed, applyCount, queue, clientCols, longTx, stall, longTxs, everDeployed>>

TimeoutLock(r) ==
  /\ LockTimeout
  /\ r \in waiting
  /\ stall >= MaxStall
  /\ Abort(r)

StageOp(r, c) ==
  /\ phase[r] \in {"planned", "applying"}
  /\ c \in plan[r] \ staged[r]
  /\ ~longTx
  /\ IF c \in cols
        THEN Abort(r)
        ELSE /\ staged' = [staged EXCEPT ![r] = @ \cup {c}]
             /\ phase' = [phase EXCEPT ![r] = "applying"]
             /\ Unwait(r)
             /\ UNCHANGED <<cols, cells, acked, lock, snap, plan, crashes,
                            deployed, applyCount, queue, clientCols>>

SendCommit(r) ==
  /\ phase[r] \in {"planned", "applying"}
  /\ staged[r] = plan[r]
  /\ phase' = [phase EXCEPT ![r] = "commitSent"]
  /\ UNCHANGED <<cols, cells, acked, lock, snap, plan, staged, crashes,
                 deployed, applyCount, queue, clientCols>>
  /\ UNCHANGED lockVars

ApplyStaged(r) ==
  /\ cols' = cols \cup staged[r]
  /\ cells' = cells \cup {<<w, c>> : w \in acked, c \in staged[r]}
  /\ applyCount' = [c \in Cols |-> IF c \in staged[r] THEN applyCount[c] + 1
                                   ELSE applyCount[c]]

CommitConflict(r) ==
  /\ phase[r] = "commitSent"
  /\ staged[r] \cap cols # {}
  /\ phase' = [phase EXCEPT ![r] = "idle"]
  /\ staged' = [staged EXCEPT ![r] = {}]
  /\ plan' = [plan EXCEPT ![r] = {}]
  /\ snap' = [snap EXCEPT ![r] = {}]
  /\ Release(r)
  /\ Unwait(r)
  /\ UNCHANGED <<cols, cells, acked, crashes, deployed, applyCount, queue,
                 clientCols>>

CommitOk(r) ==
  /\ phase[r] = "commitSent"
  /\ staged[r] \cap cols = {}
  /\ ApplyStaged(r)
  /\ phase' = [phase EXCEPT ![r] = "done"]
  /\ staged' = [staged EXCEPT ![r] = {}]
  /\ Release(r)
  /\ UNCHANGED <<acked, snap, plan, crashes, deployed, queue, clientCols>>
  /\ UNCHANGED lockVars

AckLostCommitted(r) ==
  /\ phase[r] = "commitSent"
  /\ staged[r] \cap cols = {}
  /\ crashes < MaxCrashes
  /\ ApplyStaged(r)
  /\ crashes' = crashes + 1
  /\ phase' = [phase EXCEPT ![r] = "idle"]
  /\ staged' = [staged EXCEPT ![r] = {}]
  /\ plan' = [plan EXCEPT ![r] = {}]
  /\ snap' = [snap EXCEPT ![r] = {}]
  /\ Release(r)
  /\ UNCHANGED <<acked, deployed, queue, clientCols>>
  /\ UNCHANGED lockVars

Crash(r) ==
  /\ crashes < MaxCrashes
  /\ phase[r] \notin {"idle", "done", "rejected"}
  /\ crashes' = crashes + 1
  /\ phase' = [phase EXCEPT ![r] = "idle"]
  /\ staged' = [staged EXCEPT ![r] = {}]
  /\ plan' = [plan EXCEPT ![r] = {}]
  /\ snap' = [snap EXCEPT ![r] = {}]
  /\ Release(r)
  /\ Unwait(r)
  /\ UNCHANGED <<cols, cells, acked, deployed, applyCount, queue, clientCols>>

DropExtras(r) ==
  /\ AllowDrop
  /\ phase[r] = "read"
  /\ snap[r] \ Decl[Build[r]] # {}
  /\ cols' = cols \cap Decl[Build[r]]
  /\ cells' = {x \in cells : x[2] \in Decl[Build[r]]}
  /\ phase' = [phase EXCEPT ![r] = "done"]
  /\ Release(r)
  /\ UNCHANGED <<acked, snap, plan, staged, crashes, deployed, applyCount,
                 queue, clientCols>>
  /\ UNCHANGED lockVars

Deploy(v) ==
  /\ v \in Versions \ deployed
  /\ DeployGuard => Decl[v] \subseteq cols
  /\ deployed' = deployed \cup {v}
  /\ UNCHANGED <<cols, cells, acked, lock, phase, snap, plan, staged, crashes,
                 applyCount, queue, clientCols>>
  /\ everDeployed' = everDeployed \cup {v}
  /\ UNCHANGED <<longTx, waiting, stall, longTxs>>

Rollback(v) ==
  /\ v \in deployed
  /\ Cardinality(deployed) > 1
  /\ deployed' = deployed \ {v}
  /\ UNCHANGED <<cols, cells, acked, lock, phase, snap, plan, staged, crashes,
                 applyCount, queue, clientCols>>
  /\ UNCHANGED lockVars

AppWrite(a, w) ==
  /\ a \in deployed
  /\ w \in Rows \ acked
  /\ Decl[a] \subseteq cols
  /\ waiting = {}
  /\ acked' = acked \cup {w}
  /\ cells' = cells \cup {<<w, c>> : c \in Decl[a]}
  /\ UNCHANGED <<cols, lock, phase, snap, plan, staged, crashes, deployed,
                 applyCount, queue, clientCols>>
  /\ UNCHANGED lockVars

ClientQueueWrite(w, v) ==
  /\ v \in ClientVersions \cap everDeployed
  /\ w \in Rows \ (acked \cup {x[1] : x \in queue})
  /\ queue' = queue \cup {<<w, v>>}
  /\ UNCHANGED <<cols, cells, acked, lock, phase, snap, plan, staged, crashes,
                 deployed, applyCount, clientCols>>
  /\ UNCHANGED lockVars

ClientSync(q) ==
  /\ q \in queue
  /\ Decl[q[2]] \subseteq cols
  /\ waiting = {}
  /\ queue' = queue \ {q}
  /\ acked' = acked \cup {q[1]}
  /\ cells' = cells \cup {<<q[1], c>> : c \in Decl[q[2]]}
  /\ UNCHANGED <<cols, lock, phase, snap, plan, staged, crashes, deployed,
                 applyCount, clientCols>>
  /\ UNCHANGED lockVars

ClientReconcile(v) ==
  /\ v \in ClientVersions
  /\ clientCols' = [clientCols EXCEPT ![v] = @ \cup Decl[v]]
  /\ UNCHANGED <<cols, cells, acked, lock, phase, snap, plan, staged, crashes,
                 deployed, applyCount, queue>>
  /\ UNCHANGED lockVars

LongTxBegin ==
  /\ ~longTx
  /\ longTxs < MaxLongTx
  /\ longTx' = TRUE
  /\ longTxs' = longTxs + 1
  /\ UNCHANGED <<cols, cells, acked, lock, phase, snap, plan, staged, crashes,
                 deployed, applyCount, queue, clientCols, waiting, stall, everDeployed>>

LongTxEnd ==
  /\ longTx
  /\ longTx' = FALSE
  /\ UNCHANGED <<cols, cells, acked, lock, phase, snap, plan, staged, crashes,
                 deployed, applyCount, queue, clientCols, waiting, stall, longTxs, everDeployed>>

Tick ==
  /\ waiting # {}
  /\ stall <= MaxStall
  /\ ~(LockTimeout /\ stall = MaxStall)
  /\ stall' = stall + 1
  /\ UNCHANGED <<cols, cells, acked, lock, phase, snap, plan, staged, crashes,
                 deployed, applyCount, queue, clientCols, longTx, waiting, longTxs, everDeployed>>

Next ==
  \/ \E r \in Reconcilers :
       \/ Acquire(r) \/ Read(r) \/ PlanStep(r) \/ SendCommit(r)
       \/ CommitOk(r) \/ CommitConflict(r) \/ AckLostCommitted(r) \/ Crash(r)
       \/ DropExtras(r) \/ WaitLock(r) \/ TimeoutLock(r)
       \/ \E c \in Cols : StageOp(r, c)
  \/ \E v \in Versions : Deploy(v) \/ Rollback(v)
  \/ \E a \in Versions, w \in Rows : AppWrite(a, w)
  \/ \E w \in Rows, v \in ClientVersions : ClientQueueWrite(w, v)
  \/ \E q \in queue : ClientSync(q)
  \/ \E v \in ClientVersions : ClientReconcile(v)
  \/ LongTxBegin \/ LongTxEnd \/ Tick

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ cols \subseteq Cols
  /\ cells \subseteq Rows \X Cols
  /\ acked \subseteq Rows
  /\ lock \in Reconcilers \cup {NoOne}
  /\ phase \in [Reconcilers -> Phases]
  /\ crashes \in 0..MaxCrashes
  /\ deployed \subseteq Versions
  /\ queue \subseteq Rows \X ClientVersions
  /\ waiting \subseteq Reconcilers
  /\ stall \in 0..(MaxStall + 1)
  /\ longTx \in BOOLEAN

LockedStable ==
  \A r \in Reconcilers :
    (ReadUnderLock /\ phase[r] \in {"read", "planned", "applying", "commitSent"})
      => cols = snap[r]

ExclusiveLock ==
  \A r \in Reconcilers :
    phase[r] \in {"locked", "read", "planned", "applying", "commitSent"} => lock = r

AllDeployedSupported == \A v \in deployed : Decl[v] \subseteq cols

NoDowngrade ==
  \A r \in Reconcilers :
    phase[r] \in {"planned", "applying", "commitSent"}
      => snap[r] \subseteq Decl[Build[r]]

ApplyOnce == \A c \in Cols : applyCount[c] <= 1

QueuedSyncable == \A q \in queue : Decl[q[2]] \subseteq cols

AtomicVisibility ==
  [][cols' # cols =>
       \E r \in Reconcilers : phase[r] = "commitSent" /\ cols' = cols \cup staged[r]]_vars

ColsMonotone == [][cols \subseteq cols']_vars

CellsMonotone == [][cells \subseteq cells']_vars

ClientColsMonotone == [][\A v \in ClientVersions : clientCols[v] \subseteq clientCols'[v]]_vars

AppStallBounded == stall <= MaxStall

FairSpec ==
  Spec
  /\ \A r \in Reconcilers :
       /\ WF_vars(Acquire(r)) /\ WF_vars(Read(r)) /\ WF_vars(PlanStep(r))
       /\ WF_vars(SendCommit(r)) /\ WF_vars(CommitOk(r)) /\ WF_vars(CommitConflict(r))
       /\ \A c \in Cols : WF_vars(StageOp(r, c))
       /\ WF_vars(WaitLock(r)) /\ WF_vars(TimeoutLock(r))
  /\ WF_vars(LongTxEnd) /\ WF_vars(Tick)

Converges ==
  \A r \in Reconcilers :
    (phase[r] = "idle") ~>
      ((phase[r] = "done" /\ Decl[Build[r]] \subseteq cols) \/ phase[r] = "rejected")

====
