---- MODULE reconcile ----
EXTENDS Naturals, FiniteSets

CONSTANTS Reconcilers, Versions, Cols, Rows, Decl, Build, ClientVersion,
          MaxCrashes, ReadUnderLock, DeployGuard, AllowDrop, NoOne

ASSUME /\ Versions \subseteq Nat
       /\ Decl \in [Versions -> SUBSET Cols]
       /\ Build \in [Reconcilers -> Versions]
       /\ ClientVersion \in Versions
       /\ \A v, w \in Versions : v <= w => Decl[v] \subseteq Decl[w]

MinVersion == CHOOSE v \in Versions : \A w \in Versions : v <= w

VARIABLES cols, cells, acked, lock, phase, snap, plan, staged, crashes,
          deployed, applyCount, queue, clientCols

vars == <<cols, cells, acked, lock, phase, snap, plan, staged, crashes,
          deployed, applyCount, queue, clientCols>>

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
  /\ clientCols = {}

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

Read(r) ==
  /\ \/ /\ ReadUnderLock /\ phase[r] = "locked" /\ lock = r
        /\ phase' = [phase EXCEPT ![r] = "read"]
     \/ /\ ~ReadUnderLock /\ phase[r] = "idle"
        /\ phase' = [phase EXCEPT ![r] = "read"]
  /\ snap' = [snap EXCEPT ![r] = cols]
  /\ UNCHANGED <<cols, cells, acked, lock, plan, staged, crashes, deployed,
                 applyCount, queue, clientCols>>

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

Abort(r) ==
  /\ staged' = [staged EXCEPT ![r] = {}]
  /\ plan' = [plan EXCEPT ![r] = {}]
  /\ phase' = [phase EXCEPT ![r] = "idle"]
  /\ Release(r)
  /\ UNCHANGED <<cols, cells, acked, snap, crashes, deployed, applyCount,
                 queue, clientCols>>

StageOp(r, c) ==
  /\ phase[r] \in {"planned", "applying"}
  /\ c \in plan[r] \ staged[r]
  /\ IF c \in cols
        THEN Abort(r)
        ELSE /\ staged' = [staged EXCEPT ![r] = @ \cup {c}]
             /\ phase' = [phase EXCEPT ![r] = "applying"]
             /\ UNCHANGED <<cols, cells, acked, lock, snap, plan, crashes,
                            deployed, applyCount, queue, clientCols>>

SendCommit(r) ==
  /\ phase[r] \in {"planned", "applying"}
  /\ staged[r] = plan[r]
  /\ phase' = [phase EXCEPT ![r] = "commitSent"]
  /\ UNCHANGED <<cols, cells, acked, lock, snap, plan, staged, crashes,
                 deployed, applyCount, queue, clientCols>>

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

Crash(r) ==
  /\ crashes < MaxCrashes
  /\ phase[r] \notin {"idle", "done", "rejected"}
  /\ crashes' = crashes + 1
  /\ phase' = [phase EXCEPT ![r] = "idle"]
  /\ staged' = [staged EXCEPT ![r] = {}]
  /\ plan' = [plan EXCEPT ![r] = {}]
  /\ snap' = [snap EXCEPT ![r] = {}]
  /\ Release(r)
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

Deploy(v) ==
  /\ v \in Versions \ deployed
  /\ DeployGuard => Decl[v] \subseteq cols
  /\ deployed' = deployed \cup {v}
  /\ UNCHANGED <<cols, cells, acked, lock, phase, snap, plan, staged, crashes,
                 applyCount, queue, clientCols>>

Rollback(v) ==
  /\ v \in deployed
  /\ Cardinality(deployed) > 1
  /\ deployed' = deployed \ {v}
  /\ UNCHANGED <<cols, cells, acked, lock, phase, snap, plan, staged, crashes,
                 applyCount, queue, clientCols>>

AppWrite(a, w) ==
  /\ a \in deployed
  /\ w \in Rows \ acked
  /\ Decl[a] \subseteq cols
  /\ acked' = acked \cup {w}
  /\ cells' = cells \cup {<<w, c>> : c \in Decl[a]}
  /\ UNCHANGED <<cols, lock, phase, snap, plan, staged, crashes, deployed,
                 applyCount, queue, clientCols>>

ClientQueueWrite(w) ==
  /\ w \in Rows \ (acked \cup {x[1] : x \in queue})
  /\ queue' = queue \cup {<<w, ClientVersion>>}
  /\ UNCHANGED <<cols, cells, acked, lock, phase, snap, plan, staged, crashes,
                 deployed, applyCount, clientCols>>

ClientSync(q) ==
  /\ q \in queue
  /\ Decl[q[2]] \subseteq cols
  /\ queue' = queue \ {q}
  /\ acked' = acked \cup {q[1]}
  /\ cells' = cells \cup {<<q[1], c>> : c \in Decl[q[2]]}
  /\ UNCHANGED <<cols, lock, phase, snap, plan, staged, crashes, deployed,
                 applyCount, clientCols>>

ClientReconcile ==
  /\ clientCols' = clientCols \cup Decl[ClientVersion]
  /\ UNCHANGED <<cols, cells, acked, lock, phase, snap, plan, staged, crashes,
                 deployed, applyCount, queue>>

Next ==
  \/ \E r \in Reconcilers :
       \/ Acquire(r) \/ Read(r) \/ PlanStep(r) \/ SendCommit(r)
       \/ CommitOk(r) \/ CommitConflict(r) \/ AckLostCommitted(r) \/ Crash(r)
       \/ DropExtras(r)
       \/ \E c \in Cols : StageOp(r, c)
  \/ \E v \in Versions : Deploy(v) \/ Rollback(v)
  \/ \E a \in Versions, w \in Rows : AppWrite(a, w)
  \/ \E w \in Rows : ClientQueueWrite(w)
  \/ \E q \in queue : ClientSync(q)
  \/ ClientReconcile

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ cols \subseteq Cols
  /\ cells \subseteq Rows \X Cols
  /\ acked \subseteq Rows
  /\ lock \in Reconcilers \cup {NoOne}
  /\ phase \in [Reconcilers -> Phases]
  /\ crashes \in 0..MaxCrashes
  /\ deployed \subseteq Versions
  /\ queue \subseteq Rows \X Versions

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

ClientColsMonotone == [][clientCols \subseteq clientCols']_vars

FairSpec ==
  Spec
  /\ \A r \in Reconcilers :
       /\ WF_vars(Acquire(r)) /\ WF_vars(Read(r)) /\ WF_vars(PlanStep(r))
       /\ WF_vars(SendCommit(r)) /\ WF_vars(CommitOk(r)) /\ WF_vars(CommitConflict(r))
       /\ \A c \in Cols : WF_vars(StageOp(r, c))

Converges ==
  \A r \in Reconcilers :
    (phase[r] = "idle") ~>
      ((phase[r] = "done" /\ Decl[Build[r]] \subseteq cols) \/ phase[r] = "rejected")

====
