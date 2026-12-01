---------------------------- MODULE protocol ----------------------------
EXTENDS Naturals, Sequences, FiniteSets, TLC

CONSTANTS
  Clients, MaxMut, Cap, MaxBatch, MaxVer, MaxFaults, DedupPolicy,
  AllowDrop, AllowDisc, AllowExpire, AllowDeploy, AllowOther, AllowVDrop,
  AllowRevoke, AllowVerChange, AllowBackupRestore,
  DeployKeepsLatest, TrackAct,
  NonAtomicVerdict, AckBeforeDurable, StaleMerge, NoVersionGate,
  ExpiryWipes, Resurrect, SnapCap

ASSUME DedupPolicy \in {"keep", "watermark", "ttl", "naivewatermark"}

VARIABLES
  db, cp, verdict, effects, acked, half, accepts,
  queue, out, vol, cache, ccp, saved, forgotten, nxt,
  cver, auth, online, bak, everRestored,
  net, fc, act

SrvData == <<db, cp, verdict, effects, acked, half>>
CliQueue == <<queue, out, vol>>
CliCache == <<cache, ccp>>
CliLedger == <<saved, forgotten, nxt>>
CliEnv == <<cver, auth, online>>
CliBackup == <<bak, everRestored>>
vars == <<SrvData, accepts, CliQueue, CliCache, CliLedger, CliEnv, CliBackup, net, fc, act>>
viewVars == <<SrvData, accepts, CliQueue, CliCache, CliLedger, CliEnv, CliBackup, net, fc>>

Perms == Permutations(Clients)
Max(a, b) == IF a > b THEN a ELSE b
Min(a, b) == IF a < b THEN a ELSE b
Set(s) == {s[i] : i \in DOMAIN s}

RECURSIVE Without(_, _)
Without(s, rm) ==
  IF s = <<>> THEN <<>>
  ELSE IF Head(s) \in rm THEN Without(Tail(s), rm)
  ELSE <<Head(s)>> \o Without(Tail(s), rm)

Versions == 1..MaxVer
Seqs == 1..MaxMut
Muts == Clients \X Seqs
Op(m) == IF m[2] % 2 = 1 THEN "del" ELSE "put"
EmptyRow == [st |-> "none", ver |-> 0]
Pre(m, row) == Op(m) = "put" \/ row.st = "live"
ApplyOp(m, ncp) == IF Op(m) = "put" THEN [st |-> "live", ver |-> ncp] ELSE [st |-> "tomb", ver |-> ncp]
OutOf(v) == CASE v = "applied" -> "applied" [] v = "rejected" -> "rejected" [] v = "stale" -> "unknown"

NoAct == [kind |-> "none", acc |-> TRUE, dup |-> FALSE]
NoBak == [none |-> TRUE]
Tag(kind, acc, dup) == IF TrackAct THEN [kind |-> kind, acc |-> acc, dup |-> dup] ELSE NoAct

Compacting == DedupPolicy \in {"watermark", "naivewatermark"}

ServerS == [db |-> db, cp |-> cp, vd |-> verdict, ef |-> effects, ack |-> acked]

WithWm(S, c, wm) ==
  IF ~Compacting THEN S
  ELSE LET na == Max(S.ack[c], wm)
       IN [S EXCEPT !.ack[c] = na,
                    !.vd = [m \in Muts |-> IF m[1] = c /\ m[2] <= na THEN "none" ELSE S.vd[m]]]

ProcOne(S, m) ==
  IF S.vd[m] # "none" THEN [S |-> S, v |-> S.vd[m], dup |-> TRUE]
  ELSE IF DedupPolicy = "watermark" /\ m[2] <= S.ack[m[1]] THEN [S |-> S, v |-> "stale", dup |-> TRUE]
  ELSE IF Pre(m, S.db)
       THEN LET ncp == S.cp + 1
            IN [S |-> [S EXCEPT !.db = ApplyOp(m, ncp), !.cp = ncp,
                                !.vd[m] = "applied", !.ef[m] = @ + 1],
                v |-> "applied", dup |-> FALSE]
       ELSE [S |-> [S EXCEPT !.vd[m] = "rejected"], v |-> "rejected", dup |-> FALSE]

RECURSIVE FoldSeq(_, _)
FoldSeq(S, ms) ==
  IF ms = <<>> THEN [S |-> S, vs |-> <<>>, dup |-> TRUE]
  ELSE LET r1 == ProcOne(S, Head(ms))
           rest == FoldSeq(r1.S, Tail(ms))
       IN [S |-> rest.S, vs |-> <<<<Head(ms), r1.v>>>> \o rest.vs, dup |-> r1.dup /\ rest.dup]

ReplayStep(st, m) == IF Op(m) = "put" THEN "live" ELSE IF st = "live" THEN "tomb" ELSE st
RECURSIVE ReplayStates(_, _)
ReplayStates(st, q) == IF q = <<>> THEN st ELSE ReplayStates(ReplayStep(st, Head(q)), Tail(q))

Budget == fc < MaxFaults
Spend == fc' = fc + 1

Wm(c) ==
  IF ~Compacting THEN 0
  ELSE IF queue[c] = <<>> THEN nxt[c] - 1 ELSE queue[c][1][2] - 1

Init ==
  /\ db = EmptyRow /\ cp = 0
  /\ verdict = [m \in Muts |-> "none"]
  /\ effects = [m \in Muts |-> 0]
  /\ acked = [c \in Clients |-> 0]
  /\ half = {} /\ accepts = {1}
  /\ queue = [c \in Clients |-> <<>>]
  /\ out = [m \in Muts |-> "none"]
  /\ vol = [c \in Clients |-> {}]
  /\ cache = [c \in Clients |-> EmptyRow]
  /\ ccp = [c \in Clients |-> 0]
  /\ saved = {} /\ forgotten = {}
  /\ nxt = [c \in Clients |-> 1]
  /\ cver = [c \in Clients |-> 1]
  /\ auth = [c \in Clients |-> "valid"]
  /\ online = [c \in Clients |-> TRUE]
  /\ bak = [c \in Clients |-> NoBak]
  /\ everRestored = FALSE
  /\ net = {} /\ fc = 0 /\ act = NoAct

LocalSave(c) ==
  /\ auth[c] # "revoked" /\ nxt[c] <= MaxMut /\ Len(queue[c]) < Cap
  /\ LET m == <<c, nxt[c]>>
     IN /\ queue' = [queue EXCEPT ![c] = Append(@, m)]
        /\ saved' = saved \cup {m}
        /\ nxt' = [nxt EXCEPT ![c] = @ + 1]
  /\ act' = Tag("save", TRUE, FALSE)
  /\ UNCHANGED <<SrvData, accepts, out, vol, CliCache, forgotten, CliEnv, CliBackup, net, fc>>

LocalSaveFull(c) ==
  /\ auth[c] # "revoked" /\ nxt[c] <= MaxMut /\ Len(queue[c]) >= Cap
  /\ act' = Tag("full", TRUE, FALSE)
  /\ UNCHANGED <<SrvData, accepts, CliQueue, CliCache, CliLedger, CliEnv, CliBackup, net, fc>>

SendBatch(c) ==
  /\ online[c] /\ auth[c] = "valid" /\ queue[c] # <<>>
  /\ \E k \in 1..Min(MaxBatch, Len(queue[c])) :
       LET r == [type |-> "req", c |-> c, ver |-> cver[c],
                 muts |-> SubSeq(queue[c], 1, k), wm |-> Wm(c)]
       IN /\ r \notin net /\ net' = net \cup {r}
  /\ act' = Tag("send", TRUE, FALSE)
  /\ UNCHANGED <<SrvData, accepts, CliQueue, CliCache, CliLedger, CliEnv, CliBackup, fc>>

ReqSnap(c) ==
  /\ online[c] /\ auth[c] = "valid"
  /\ LET q == [type |-> "snapreq", c |-> c, ver |-> cver[c]]
     IN /\ q \notin net /\ net' = net \cup {q}
  /\ act' = Tag("reqsnap", TRUE, FALSE)
  /\ UNCHANGED <<SrvData, accepts, CliQueue, CliCache, CliLedger, CliEnv, CliBackup, fc>>

AllStored(r) == \A m \in Set(r.muts) : verdict[m] # "none"

ProcessReq(r) ==
  /\ r \in net /\ r.type = "req" /\ auth[r.c] # "revoked"
  /\ \/ /\ (r.ver \in accepts \/ NoVersionGate)
        /\ (~NonAtomicVerdict \/ AllStored(r))
        /\ LET s1 == WithWm(ServerS, r.c, r.wm)
               f == FoldSeq(s1, r.muts)
           IN /\ db' = f.S.db /\ cp' = f.S.cp /\ verdict' = f.S.vd
              /\ effects' = f.S.ef /\ acked' = f.S.ack
              /\ net' = net \cup {[type |-> "resp", c |-> r.c, status |-> "ok", vs |-> f.vs]}
              /\ act' = Tag("proc", r.ver \in accepts, f.dup)
        /\ UNCHANGED half
     \/ /\ r.ver \notin accepts /\ ~NoVersionGate
        /\ net' = net \cup {[type |-> "resp", c |-> r.c, status |-> "upgrade", vs |-> <<>>]}
        /\ act' = Tag("proc", FALSE, FALSE)
        /\ UNCHANGED SrvData
  /\ UNCHANGED <<accepts, CliQueue, CliCache, CliLedger, CliEnv, CliBackup, fc>>

ApplyOnly(r) ==
  /\ NonAtomicVerdict /\ r \in net /\ r.type = "req"
  /\ auth[r.c] # "revoked" /\ r.ver \in accepts
  /\ \E m \in Set(r.muts) :
       /\ verdict[m] = "none" /\ m \notin half
       /\ IF Pre(m, db)
          THEN /\ db' = ApplyOp(m, cp + 1) /\ cp' = cp + 1
               /\ effects' = [effects EXCEPT ![m] = @ + 1]
               /\ half' = half \cup {m}
               /\ UNCHANGED <<verdict, acked>>
          ELSE /\ verdict' = [verdict EXCEPT ![m] = "rejected"]
               /\ UNCHANGED <<db, cp, effects, acked, half>>
  /\ act' = Tag("apply", TRUE, FALSE)
  /\ UNCHANGED <<accepts, CliQueue, CliCache, CliLedger, CliEnv, CliBackup, net, fc>>

FinishVerdict ==
  /\ NonAtomicVerdict
  /\ \E m \in half :
       /\ verdict' = [verdict EXCEPT ![m] = "applied"]
       /\ half' = half \ {m}
  /\ act' = Tag("finish", TRUE, FALSE)
  /\ UNCHANGED <<db, cp, effects, acked, accepts, CliQueue, CliCache, CliLedger, CliEnv, CliBackup, net, fc>>

ServerRestart ==
  /\ half # {}
  /\ half' = {}
  /\ act' = Tag("srvrestart", TRUE, FALSE)
  /\ UNCHANGED <<db, cp, verdict, effects, acked, accepts, CliQueue, CliCache, CliLedger, CliEnv, CliBackup, net, fc>>

ServerSnap(q) ==
  /\ q \in net /\ q.type = "snapreq" /\ auth[q.c] # "revoked"
  /\ \/ /\ (q.ver \in accepts \/ NoVersionGate)
        /\ LET s == [type |-> "snap", c |-> q.c, cp |-> cp, row |-> db]
           IN /\ s \notin net /\ Cardinality({x \in net : x.type = "snap" /\ x.c = q.c}) < SnapCap
              /\ net' = net \cup {s}
     \/ /\ q.ver \notin accepts /\ ~NoVersionGate
        /\ LET u == [type |-> "resp", c |-> q.c, status |-> "upgrade", vs |-> <<>>]
           IN /\ u \notin net /\ net' = net \cup {u}
  /\ act' = Tag("snap", TRUE, FALSE)
  /\ UNCHANGED <<SrvData, accepts, CliQueue, CliCache, CliLedger, CliEnv, CliBackup, fc>>

RecvResp(c) ==
  /\ online[c] /\ auth[c] # "revoked"
  /\ \E resp \in net :
       /\ resp.type = "resp" /\ resp.c = c /\ resp.status = "ok"
       /\ LET app == {p \in Set(resp.vs) : p[1] \in Set(queue[c])}
              Immediate(p) == ~(AckBeforeDurable /\ p[2] = "rejected")
          IN /\ app # {}
             /\ queue' = [queue EXCEPT ![c] = Without(@, {p[1] : p \in app})]
             /\ out' = [m \in Muts |->
                  IF \E p \in app : p[1] = m /\ Immediate(p)
                  THEN OutOf((CHOOSE p \in app : p[1] = m)[2])
                  ELSE out[m]]
             /\ vol' = [vol EXCEPT ![c] = @ \cup {p \in app : ~Immediate(p)}]
  /\ act' = Tag("recv", TRUE, FALSE)
  /\ UNCHANGED <<SrvData, accepts, CliCache, CliLedger, CliEnv, CliBackup, net, fc>>

Persist(c) ==
  /\ AckBeforeDurable /\ vol[c] # {}
  /\ out' = [m \in Muts |->
       IF \E p \in vol[c] : p[1] = m THEN OutOf((CHOOSE p \in vol[c] : p[1] = m)[2]) ELSE out[m]]
  /\ vol' = [vol EXCEPT ![c] = {}]
  /\ act' = Tag("persist", TRUE, FALSE)
  /\ UNCHANGED <<SrvData, accepts, queue, CliCache, CliLedger, CliEnv, CliBackup, net, fc>>

ClientCrash(c) ==
  /\ vol[c] # {}
  /\ vol' = [vol EXCEPT ![c] = {}]
  /\ act' = Tag("crash", TRUE, FALSE)
  /\ UNCHANGED <<SrvData, accepts, queue, out, CliCache, CliLedger, CliEnv, CliBackup, net, fc>>

MergeSnap(c) ==
  /\ online[c] /\ auth[c] # "revoked"
  /\ \E s \in net :
       /\ s.type = "snap" /\ s.c = c
       /\ LET newer == StaleMerge \/ s.cp > ccp[c]
          IN /\ cache' = [cache EXCEPT ![c] =
                  IF ~newer THEN cache[c]
                  ELSE IF Resurrect /\ s.row.st = "tomb" /\ cache[c].st = "live" THEN cache[c]
                  ELSE s.row]
             /\ ccp' = [ccp EXCEPT ![c] = IF newer THEN s.cp ELSE ccp[c]]
       /\ net' = net \ {s}
  /\ act' = Tag("merge", TRUE, FALSE)
  /\ UNCHANGED <<SrvData, accepts, CliQueue, CliLedger, CliEnv, CliBackup, fc>>

Disconnect(c) ==
  /\ AllowDisc /\ Budget /\ online[c]
  /\ online' = [online EXCEPT ![c] = FALSE] /\ Spend
  /\ act' = Tag("disconnect", TRUE, FALSE)
  /\ UNCHANGED <<SrvData, accepts, CliQueue, CliCache, CliLedger, cver, auth, CliBackup, net>>

Reconnect(c) ==
  /\ ~online[c]
  /\ online' = [online EXCEPT ![c] = TRUE]
  /\ act' = Tag("reconnect", TRUE, FALSE)
  /\ UNCHANGED <<SrvData, accepts, CliQueue, CliCache, CliLedger, cver, auth, CliBackup, net, fc>>

AuthExpire(c) ==
  /\ AllowExpire /\ Budget /\ auth[c] = "valid"
  /\ auth' = [auth EXCEPT ![c] = "expired"] /\ Spend
  /\ queue' = IF ExpiryWipes THEN [queue EXCEPT ![c] = <<>>] ELSE queue
  /\ act' = Tag("expire", TRUE, FALSE)
  /\ UNCHANGED <<SrvData, accepts, out, vol, CliCache, CliLedger, cver, online, CliBackup, net>>

AuthRefresh(c) ==
  /\ auth[c] = "expired"
  /\ auth' = [auth EXCEPT ![c] = "valid"]
  /\ act' = Tag("refresh", TRUE, FALSE)
  /\ UNCHANGED <<SrvData, accepts, CliQueue, CliCache, CliLedger, cver, online, CliBackup, net, fc>>

AuthRevoke(c) ==
  /\ AllowRevoke /\ Budget /\ auth[c] # "revoked"
  /\ auth' = [auth EXCEPT ![c] = "revoked"] /\ Spend
  /\ forgotten' = forgotten \cup Set(queue[c])
  /\ queue' = [queue EXCEPT ![c] = <<>>]
  /\ vol' = [vol EXCEPT ![c] = {}]
  /\ cache' = [cache EXCEPT ![c] = EmptyRow] /\ ccp' = [ccp EXCEPT ![c] = 0]
  /\ act' = Tag("revoke", TRUE, FALSE)
  /\ UNCHANGED <<SrvData, accepts, out, saved, nxt, cver, online, CliBackup, net>>

ChangeVersion(c, v) ==
  /\ cache' = [cache EXCEPT ![c] = EmptyRow] /\ ccp' = [ccp EXCEPT ![c] = 0]
  /\ cver' = [cver EXCEPT ![c] = v]
  /\ act' = Tag("upgrade", TRUE, FALSE)
  /\ UNCHANGED <<SrvData, accepts, CliQueue, CliLedger, auth, online, CliBackup, net>>

AutoUpgrade(c) ==
  /\ auth[c] # "revoked" /\ cver[c] \notin accepts /\ cver[c] < Max(MaxVer, 1)
  /\ \E v \in accepts : v > cver[c] /\ ChangeVersion(c, v) /\ UNCHANGED fc

VersionFault(c) ==
  /\ AllowVerChange /\ Budget /\ auth[c] # "revoked"
  /\ \E v \in Versions \ {cver[c]} : ChangeVersion(c, v) /\ Spend

Deploy ==
  /\ AllowDeploy /\ Budget
  /\ \E a \in SUBSET Versions :
       /\ a # {} /\ a # accepts /\ (~DeployKeepsLatest \/ MaxVer \in a)
       /\ accepts' = a
  /\ Spend
  /\ act' = Tag("deploy", TRUE, FALSE)
  /\ UNCHANGED <<SrvData, CliQueue, CliCache, CliLedger, CliEnv, CliBackup, net>>

OtherWrite ==
  /\ AllowOther /\ Budget
  /\ \E st \in {"live", "tomb"} :
       /\ db' = [st |-> st, ver |-> cp + 1] /\ cp' = cp + 1
  /\ Spend
  /\ act' = Tag("other", TRUE, FALSE)
  /\ UNCHANGED <<verdict, effects, acked, half, accepts, CliQueue, CliCache, CliLedger, CliEnv, CliBackup, net>>

DropMessage ==
  /\ AllowDrop /\ Budget
  /\ \E x \in net : net' = net \ {x}
  /\ Spend
  /\ act' = Tag("drop", TRUE, FALSE)
  /\ UNCHANGED <<SrvData, accepts, CliQueue, CliCache, CliLedger, CliEnv, CliBackup>>

VerdictDrop ==
  /\ DedupPolicy = "ttl" /\ AllowVDrop /\ Budget
  /\ \E m \in Muts :
       /\ verdict[m] # "none" /\ verdict' = [verdict EXCEPT ![m] = "none"]
  /\ Spend
  /\ act' = Tag("vdrop", TRUE, FALSE)
  /\ UNCHANGED <<db, cp, effects, acked, half, accepts, CliQueue, CliCache, CliLedger, CliEnv, CliBackup, net>>

TakeBackup(c) ==
  /\ AllowBackupRestore /\ bak[c] = NoBak /\ auth[c] # "revoked"
  /\ bak' = [bak EXCEPT ![c] = [queue |-> queue[c], out |-> out, cache |-> cache[c], ccp |-> ccp[c]]]
  /\ act' = Tag("backup", TRUE, FALSE)
  /\ UNCHANGED <<SrvData, accepts, CliQueue, CliCache, CliLedger, CliEnv, everRestored, net, fc>>

RestoreBackup(c) ==
  /\ AllowBackupRestore /\ Budget /\ bak[c] # NoBak /\ auth[c] # "revoked"
  /\ LET b == bak[c]
         lost == {m \in saved : m[1] = c /\ m \notin Set(b.queue) /\ b.out[m] = "none"}
     IN /\ queue' = [queue EXCEPT ![c] = b.queue]
        /\ out' = [m \in Muts |-> IF m[1] = c THEN b.out[m] ELSE out[m]]
        /\ vol' = [vol EXCEPT ![c] = {}]
        /\ cache' = [cache EXCEPT ![c] = b.cache]
        /\ ccp' = [ccp EXCEPT ![c] = b.ccp]
        /\ forgotten' = forgotten \cup lost
  /\ everRestored' = TRUE /\ Spend
  /\ act' = Tag("restore", TRUE, FALSE)
  /\ UNCHANGED <<SrvData, accepts, saved, nxt, CliEnv, bak, net>>

ClientStep(c) ==
  \/ LocalSave(c) \/ LocalSaveFull(c) \/ SendBatch(c) \/ ReqSnap(c)
  \/ RecvResp(c) \/ Persist(c) \/ ClientCrash(c) \/ MergeSnap(c)
  \/ Disconnect(c) \/ Reconnect(c) \/ AuthExpire(c) \/ AuthRefresh(c)
  \/ AuthRevoke(c) \/ AutoUpgrade(c) \/ VersionFault(c)
  \/ TakeBackup(c) \/ RestoreBackup(c)

ProcessAny == \E r \in net : ProcessReq(r)
SnapAny == \E q \in net : ServerSnap(q)
ProcessFor(c) == \E r \in net : r.c = c /\ ProcessReq(r)
SnapFor(c) == \E q \in net : q.c = c /\ ServerSnap(q)
ApplyAny == \E r \in net : ApplyOnly(r)

Next ==
  \/ \E c \in Clients : ClientStep(c)
  \/ ProcessAny \/ SnapAny \/ ApplyAny \/ FinishVerdict \/ ServerRestart
  \/ Deploy \/ OtherWrite \/ DropMessage \/ VerdictDrop

Spec == Init /\ [][Next]_vars

Fairness ==
  /\ \A c \in Clients :
       /\ WF_vars(SendBatch(c)) /\ WF_vars(ReqSnap(c))
       /\ WF_vars(RecvResp(c)) /\ WF_vars(MergeSnap(c))
       /\ WF_vars(Reconnect(c)) /\ WF_vars(AuthRefresh(c))
       /\ WF_vars(AutoUpgrade(c))
       /\ WF_vars(ProcessFor(c)) /\ WF_vars(SnapFor(c))

LiveSpec == Spec /\ Fairness

TypeOK ==
  /\ db \in [st : {"none", "live", "tomb"}, ver : Nat]
  /\ cp \in Nat
  /\ verdict \in [Muts -> {"none", "applied", "rejected"}]
  /\ effects \in [Muts -> Nat]
  /\ acked \in [Clients -> Nat]
  /\ half \subseteq Muts
  /\ accepts \subseteq Versions /\ accepts # {}
  /\ \A c \in Clients : queue[c] \in Seq(Muts) /\ Len(queue[c]) <= Cap
  /\ out \in [Muts -> {"none", "applied", "rejected", "unknown"}]
  /\ vol \in [Clients -> SUBSET (Muts \X {"applied", "rejected", "stale"})]
  /\ cache \in [Clients -> [st : {"none", "live", "tomb"}, ver : Nat]]
  /\ ccp \in [Clients -> Nat]
  /\ saved \subseteq Muts /\ forgotten \subseteq Muts
  /\ nxt \in [Clients -> 1..(MaxMut + 1)]
  /\ cver \in [Clients -> Versions]
  /\ auth \in [Clients -> {"valid", "expired", "revoked"}]
  /\ online \in [Clients -> BOOLEAN]
  /\ everRestored \in BOOLEAN
  /\ fc \in 0..MaxFaults

NoSilentLoss ==
  \A m \in saved : m \in Set(queue[m[1]]) \/ out[m] # "none" \/ m \in forgotten

AtMostOnceEffect == \A m \in Muts : effects[m] <= 1

NoResurrection == \A c \in Clients : ccp[c] >= db.ver => cache[c] = db

NoPhantomConfirmation ==
  \A m \in Muts : /\ out[m] = "applied" => effects[m] >= 1
                  /\ out[m] = "rejected" => effects[m] = 0

UnknownOnlyAfterRestore == \A m \in Muts : out[m] = "unknown" => everRestored

VerdictStability ==
  [][\A m \in Muts :
       verdict[m] # "none" =>
         \/ verdict'[m] = verdict[m]
         \/ (Compacting /\ m[2] <= acked'[m[1]])]_vars

DuplicateHarmless ==
  [][(act'.kind = "proc" /\ act'.dup) => (db' = db /\ cp' = cp /\ effects' = effects)]_vars

PendingDurable ==
  [][\A c \in Clients : \A m \in Set(queue[c]) :
       m \notin Set(queue'[c]) => (out'[m] # "none" \/ m \in forgotten')]_vars

NoStaleRegression ==
  [][\A c \in Clients :
       \/ ccp'[c] >= ccp[c] /\ cache'[c].ver >= cache[c].ver
       \/ cache'[c] = EmptyRow /\ ccp'[c] = 0 /\ (cver'[c] # cver[c] \/ auth'[c] = "revoked")
       \/ act'.kind = "restore"]_vars

FailClosedVersion ==
  [][(act'.kind = "proc" /\ ~act'.acc) =>
       (db' = db /\ cp' = cp /\ verdict' = verdict /\ effects' = effects /\ acked' = acked)]_vars

AuthExpiryPreservesWork ==
  [][\A c \in Clients :
       (auth[c] = "valid" /\ auth'[c] = "expired") => (queue'[c] = queue[c] /\ out' = out)]_vars

StorageFullRefusal ==
  [][act'.kind = "full" => (saved' = saved /\ queue' = queue)]_vars

NoUnknownOutcome == \A m \in Muts : out[m] # "unknown"
NeverRejected == \A m \in Muts : out[m] # "rejected"
NeverForgotten == forgotten = {}

Resolved(m) == out[m] # "none" \/ m \in forgotten

LiveResolved == \A m \in Muts : (m \in saved) ~> Resolved(m)

Converged(c) == ReplayStates(cache[c].st, queue[c]) = ReplayStates(db.st, queue[c])

LiveConverged == \A c \in Clients : <>[]Converged(c)

=======================================================================
