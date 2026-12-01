---------------------------- MODULE room ----------------------------
EXTENDS Naturals, Sequences, FiniteSets, TLC

CONSTANTS
  Clients, Hosts, Mal, NewClients, Room2Clients,
  SystemIds, MalIds, HonestPays, AttackPays, Claims,
  MaxFaults, Faults, MaxAttack,
  SysEnabled, SystemIdsReserved, GuardedSystemCommit, BindIdentity, ServerDedup,
  StorageIdempotent, AckAfterDurable, EnforceViews, MembershipChecked, VersionGate,
  DecidedFirst

VARIABLES
  log, ddR, mlog, up, reg, infl, sysUsed,
  conn, clog, pend,
  net, fc, att, need, sent

vars == <<log, ddR, mlog, up, reg, infl, sysUsed, conn, clog, pend, net, fc, att, need, sent>>

Range(s) == {s[i] : i \in DOMAIN s}
EntryIds(s) == {s[i].id : i \in DOMAIN s}
RoomOf(c) == IF c \in Room2Clients THEN "r2" ELSE "r1"
Rooms == {RoomOf(c) : c \in Clients}
VerOf(c) == IF c \in NewClients THEN 2 ELSE 1
LiveClients == Clients \ NewClients
FaultOK(k) == fc < MaxFaults /\ k \in Faults
Known(r) == EntryIds(log[r]) \cup ddR[r]
Member(c, r) == ~MembershipChecked \/ RoomOf(c) = r
Auth(r) == {c \in reg[r] : c \in Hosts /\ Member(c, r)} # {}
PendIds(c) == {pend[c][i].id : i \in DOMAIN pend[c]}

RECURSIVE Fresh(_, _)
Fresh(es, n) ==
  IF es = <<>> THEN <<>>
  ELSE IF Head(es).seq > n THEN es
  ELSE Fresh(Tail(es), n)

RECURSIVE EntriesOf(_, _)
EntriesOf(es, id) ==
  IF es = <<>> THEN <<>>
  ELSE IF Head(es).id = id THEN <<Head(es)>> \o EntriesOf(Tail(es), id)
  ELSE EntriesOf(Tail(es), id)

RECURSIVE WithoutIds(_, _)
WithoutIds(s, ids) ==
  IF s = <<>> THEN <<>>
  ELSE IF Head(s).id \in ids THEN WithoutIds(Tail(s), ids)
  ELSE <<Head(s)>> \o WithoutIds(Tail(s), ids)

ApplyEntries(cl, es) ==
  LET f == Fresh(es, Len(cl))
  IN IF f # <<>> /\ f[1].seq = Len(cl) + 1 THEN cl \o f ELSE cl

Valid(pay, actor) == pay = "ok" \/ (pay = "admin" /\ actor \in Hosts)

DropClients(n, S) ==
  {x \in n : IF x.t \in {"cmd", "sync"} THEN x.from \notin S ELSE x.to \notin S}

Fanout(r, e) ==
  {[t |-> "committed", to |-> c, room |-> r, entries |-> <<e>>] : c \in {d \in reg[r] : Member(d, r)}}

Init ==
  /\ log = [r \in Rooms |-> <<>>]
  /\ ddR = [r \in Rooms |-> {}]
  /\ mlog = [r \in Rooms |-> <<>>]
  /\ up = [r \in Rooms |-> TRUE]
  /\ reg = [r \in Rooms |-> {}]
  /\ infl = [r \in Rooms |-> <<>>]
  /\ sysUsed = [r \in Rooms |-> {}]
  /\ conn = [c \in Clients |-> FALSE]
  /\ clog = [c \in Clients |-> <<>>]
  /\ \E plan \in [Clients -> HonestPays] :
       pend = [c \in Clients |->
                 IF plan[c] = "none" THEN <<>>
                 ELSE <<[id |-> <<c, 1>>, pay |-> plan[c]]>>]
  /\ net = {}
  /\ fc = 0
  /\ att = 0
  /\ need = [c \in Clients |-> FALSE]
  /\ sent = [c \in Clients |-> FALSE]

Connect(c) ==
  LET r == RoomOf(c) IN
  /\ ~conn[c]
  /\ up[r]
  /\ conn' = [conn EXCEPT ![c] = TRUE]
  /\ reg' = [reg EXCEPT ![r] = @ \cup {c}]
  /\ need' = [need EXCEPT ![c] = TRUE]
  /\ sent' = [sent EXCEPT ![c] = FALSE]
  /\ net' = IF c \in Hosts /\ Member(c, r) /\ ~Auth(r)
             THEN net \cup {[t |-> "welcome", to |-> d, room |-> r, entries |-> log[r]] :
                              d \in {e \in reg[r] : e \notin Hosts /\ Member(e, r)}}
             ELSE net
  /\ UNCHANGED <<log, ddR, mlog, up, infl, sysUsed, clog, pend, fc, att>>

Disconnect(c) ==
  /\ conn[c]
  /\ FaultOK("disc")
  /\ conn' = [conn EXCEPT ![c] = FALSE]
  /\ reg' = [r \in Rooms |-> reg[r] \ {c}]
  /\ net' = DropClients(net, {c})
  /\ fc' = fc + 1
  /\ UNCHANGED <<log, ddR, mlog, up, infl, sysUsed, clog, pend, att, need, sent>>

SendCmd(c) ==
  LET r == RoomOf(c)
      p == pend[c][1]
      m == [t |-> "cmd", from |-> c, claimed |-> c, dest |-> r, room |-> r,
            id |-> p.id, pay |-> p.pay, ver |-> VerOf(c)]
  IN
  /\ conn[c]
  /\ pend[c] # <<>>
  /\ ~sent[c]
  /\ net' = net \cup {m}
  /\ sent' = [sent EXCEPT ![c] = TRUE]
  /\ UNCHANGED <<log, ddR, mlog, up, reg, infl, sysUsed, conn, clog, pend, fc, att, need>>

SyncReq(c) ==
  LET r == RoomOf(c)
      m == [t |-> "sync", from |-> c, dest |-> r, room |-> r,
            fromSeq |-> Len(clog[c]), ver |-> VerOf(c)]
  IN
  /\ conn[c]
  /\ need[c]
  /\ net' = net \cup {m}
  /\ need' = [need EXCEPT ![c] = FALSE]
  /\ UNCHANGED <<log, ddR, mlog, up, reg, infl, sysUsed, conn, clog, pend, fc, att, sent>>

MalSend(c) ==
  LET r == RoomOf(c) IN
  /\ c \in Mal
  /\ conn[c]
  /\ att < MaxAttack
  /\ \E id \in MalIds, claimed \in Claims, pay \in AttackPays :
       net' = net \cup {[t |-> "cmd", from |-> c, claimed |-> claimed, dest |-> r,
                         room |-> r, id |-> id, pay |-> pay, ver |-> 1]}
  /\ att' = att + 1
  /\ UNCHANGED <<log, ddR, mlog, up, reg, infl, sysUsed, conn, clog, pend, fc, need, sent>>

Misroute(m) ==
  /\ m \in net
  /\ m.t = "cmd"
  /\ FaultOK("misroute")
  /\ \E r2 \in Rooms \ {m.dest} :
       /\ up[r2]
       /\ reg' = [reg EXCEPT ![r2] = @ \cup {m.from}]
       /\ net' = net \cup {[m EXCEPT !.dest = r2]}
  /\ fc' = fc + 1
  /\ UNCHANGED <<log, ddR, mlog, up, infl, sysUsed, conn, clog, pend, att, need, sent>>

Result(m) ==
  LET r == m.dest
      refuse == EnforceViews /\ m.from \notin Hosts /\ ~Auth(r)
      common == \/ m.from \notin reg[r]
                \/ (VersionGate /\ m.ver # 1)
                \/ ~Member(m.from, r)
      cmdIgnored == \/ common
                    \/ (BindIdentity /\ m.claimed # m.from)
                    \/ (SystemIdsReserved /\ m.id \in SystemIds)
      actor == IF BindIdentity THEN m.from ELSE m.claimed
      same == [ok |-> TRUE, log |-> log[r], ddR |-> ddR[r], mlog |-> mlog[r],
               infl |-> infl[r], out |-> {}]
      rejectedMsg == [t |-> "rejected", to |-> m.from, room |-> r, id |-> m.id, contra |-> FALSE]
      refusedMsg == [rejectedMsg EXCEPT !.contra = m.id \in EntryIds(log[r])]
      e == [seq |-> Len(mlog[r]) + 1, id |-> m.id, actor |-> actor, sender |-> m.from,
            room |-> m.room, pay |-> m.pay, viaAuth |-> Auth(r), ver |-> m.ver]
      noop == StorageIdempotent /\ m.id \in Known(r)
  IN
  IF m.t = "sync" THEN
    IF common \/ refuse THEN same
    ELSE [same EXCEPT !.out = {[t |-> "welcome", to |-> m.from, room |-> r,
            entries |-> SubSeq(log[r], m.fromSeq + 1, Len(log[r]))]}]
  ELSE IF cmdIgnored THEN same
  ELSE IF refuse /\ ~(DecidedFirst /\ m.id \in Known(r)) THEN
    [same EXCEPT !.out = {refusedMsg}]
  ELSE IF ServerDedup /\ m.id \in Known(r) THEN
    IF m.id \in EntryIds(log[r])
    THEN [same EXCEPT !.out = {[t |-> "committed", to |-> m.from, room |-> r,
            entries |-> EntriesOf(log[r], m.id)]}]
    ELSE [same EXCEPT !.out = {rejectedMsg}]
  ELSE IF ~Valid(m.pay, actor) THEN
    [same EXCEPT !.ddR = ddR[r] \cup {m.id}, !.out = {rejectedMsg}]
  ELSE IF AckAfterDurable THEN
    [same EXCEPT !.log = IF noop THEN log[r] ELSE Append(log[r], e),
                 !.mlog = Append(mlog[r], e), !.out = Fanout(r, e)]
  ELSE IF infl[r] # <<>> THEN [same EXCEPT !.ok = FALSE]
  ELSE [same EXCEPT !.mlog = Append(mlog[r], e), !.infl = <<e>>, !.out = Fanout(r, e)]

ServerStep(m, mode) ==
  LET r == m.dest
      res == Result(m)
      cl == {c \in Clients : RoomOf(c) = r}
  IN
  /\ m \in net
  /\ m.t \in {"cmd", "sync"}
  /\ up[r]
  /\ res.ok
  /\ CASE mode = "normal" ->
            /\ net' = (net \ {m}) \cup res.out
            /\ UNCHANGED <<up, reg, conn, fc, need, sent>>
       [] mode = "keep" ->
            /\ FaultOK("dup")
            /\ net' = net \cup res.out
            /\ fc' = fc + 1
            /\ UNCHANGED <<up, reg, conn, need, sent>>
       [] mode = "crash" ->
            /\ m.t = "cmd"
            /\ FaultOK("commitcrash")
            /\ up' = [up EXCEPT ![r] = FALSE]
            /\ reg' = [reg EXCEPT ![r] = {}]
            /\ conn' = [c \in Clients |-> IF c \in cl THEN FALSE ELSE conn[c]]
            /\ net' = DropClients(net \ {m}, cl)
            /\ fc' = fc + 1
  /\ log' = [log EXCEPT ![r] = res.log]
  /\ ddR' = [ddR EXCEPT ![r] = res.ddR]
  /\ mlog' = IF mode = "crash" THEN [mlog EXCEPT ![r] = <<>>] ELSE [mlog EXCEPT ![r] = res.mlog]
  /\ infl' = IF mode = "crash" THEN [infl EXCEPT ![r] = <<>>] ELSE [infl EXCEPT ![r] = res.infl]
  /\ UNCHANGED <<sysUsed, clog, pend, att, need, sent>>

Persist(r) ==
  /\ up[r]
  /\ infl[r] # <<>>
  /\ LET e == infl[r][1]
         noop == StorageIdempotent /\ e.id \in Known(r)
     IN log' = [log EXCEPT ![r] = IF noop \/ e.seq # Len(@) + 1 THEN @ ELSE Append(@, e)]
  /\ infl' = [infl EXCEPT ![r] = <<>>]
  /\ UNCHANGED <<ddR, mlog, up, reg, sysUsed, conn, clog, pend, net, fc, att, need, sent>>

SysCommit(r) ==
  /\ SysEnabled
  /\ up[r]
  /\ \E s \in SystemIds \ sysUsed[r] :
       /\ (~GuardedSystemCommit \/ s \notin Known(r))
       /\ LET e == [seq |-> Len(mlog[r]) + 1, id |-> s, actor |-> "system", sender |-> "system",
                    room |-> r, pay |-> "ok", viaAuth |-> TRUE, ver |-> 1]
              noop == StorageIdempotent /\ s \in Known(r)
          IN /\ log' = [log EXCEPT ![r] = IF noop THEN @ ELSE Append(@, e)]
             /\ mlog' = [mlog EXCEPT ![r] = Append(@, e)]
             /\ net' = net \cup Fanout(r, e)
             /\ sysUsed' = [sysUsed EXCEPT ![r] = @ \cup {s}]
  /\ UNCHANGED <<ddR, up, reg, infl, conn, clog, pend, fc, att, need, sent>>

Crash(r) ==
  LET cl == {c \in Clients : RoomOf(c) = r} IN
  /\ up[r]
  /\ FaultOK("crash")
  /\ up' = [up EXCEPT ![r] = FALSE]
  /\ reg' = [reg EXCEPT ![r] = {}]
  /\ mlog' = [mlog EXCEPT ![r] = <<>>]
  /\ infl' = [infl EXCEPT ![r] = <<>>]
  /\ conn' = [c \in Clients |-> IF c \in cl THEN FALSE ELSE conn[c]]
  /\ net' = DropClients(net, cl)
  /\ fc' = fc + 1
  /\ UNCHANGED <<log, ddR, sysUsed, clog, pend, att, need, sent>>

Hydrate(r) ==
  /\ ~up[r]
  /\ up' = [up EXCEPT ![r] = TRUE]
  /\ mlog' = [mlog EXCEPT ![r] = log[r]]
  /\ infl' = [infl EXCEPT ![r] = <<>>]
  /\ UNCHANGED <<log, ddR, reg, sysUsed, conn, clog, pend, net, fc, att, need, sent>>

ClientRecv(m, mode) ==
  LET c == m.to
      nl == IF m.t = "rejected" THEN clog[c] ELSE ApplyEntries(clog[c], m.entries)
      decided == EntryIds(nl)
  IN
  /\ m \in net
  /\ m.t \in {"committed", "welcome", "rejected"}
  /\ conn[c]
  /\ mode = "normal"
  /\ net' = net \ {m}
  /\ fc' = fc
  /\ clog' = [clog EXCEPT ![c] = nl]
  /\ pend' = [pend EXCEPT ![c] = IF m.t = "rejected" THEN WithoutIds(@, {m.id}) ELSE WithoutIds(@, decided)]
  /\ need' = [need EXCEPT ![c] = @ \/ (m.t # "rejected" /\ Fresh(m.entries, Len(clog[c])) # <<>> /\ nl = clog[c])]
  /\ UNCHANGED <<log, ddR, mlog, up, reg, infl, sysUsed, conn, att, sent>>

Loss(m) ==
  /\ m \in net
  /\ FaultOK("loss")
  /\ net' = net \ {m}
  /\ fc' = fc + 1
  /\ need' = [need EXCEPT ![IF m.t \in {"cmd", "sync"} THEN m.from ELSE m.to] = TRUE]
  /\ sent' = [sent EXCEPT ![IF m.t \in {"cmd", "sync"} THEN m.from ELSE m.to] = FALSE]
  /\ UNCHANGED <<log, ddR, mlog, up, reg, infl, sysUsed, conn, clog, pend, att>>

Next ==
  \/ \E c \in Clients : Connect(c) \/ Disconnect(c) \/ SyncReq(c) \/ MalSend(c)
  \/ \E c \in Clients : SendCmd(c)
  \/ \E m \in net : \E mode \in {"normal", "keep", "crash"} : ServerStep(m, mode)
  \/ \E m \in net : ClientRecv(m, "normal")
  \/ \E m \in net : Loss(m) \/ Misroute(m)
  \/ \E r \in Rooms : Persist(r) \/ SysCommit(r) \/ Crash(r) \/ Hydrate(r)

Fairness ==
  /\ \A c \in Clients : WF_vars(Connect(c))
  /\ \A c \in Clients : WF_vars(SyncReq(c))
  /\ \A c \in Clients : WF_vars(SendCmd(c))
  /\ \A r \in Rooms : WF_vars(Hydrate(r))
  /\ \A r \in Rooms : WF_vars(Persist(r))
  /\ WF_vars(\E m \in net : ServerStep(m, "normal"))
  /\ WF_vars(\E m \in net : ClientRecv(m, "normal"))

Spec == Init /\ [][Next]_vars /\ Fairness
SpecNoFair == Init /\ [][Next]_vars

TypeOK ==
  /\ \A r \in Rooms : /\ Len(log[r]) \in Nat /\ up[r] \in BOOLEAN /\ Len(infl[r]) <= 1
  /\ \A c \in Clients : conn[c] \in BOOLEAN /\ Len(pend[c]) <= 1
  /\ fc \in 0..MaxFaults
  /\ att \in 0..MaxAttack

LogContiguous == \A r \in Rooms : \A i \in DOMAIN log[r] : log[r][i].seq = i

NoDuplicateEffect ==
  \A r \in Rooms : \A i, j \in DOMAIN log[r] : i # j => log[r][i].id # log[r][j].id

IsPrefix(a, b) == Len(a) <= Len(b) /\ \A i \in DOMAIN a : a[i] = b[i]

MemoryNeverAheadOfStorage == \A r \in Rooms : up[r] => IsPrefix(mlog[r], log[r])

ServerMemoryEqualsStorageAfterQuiesce ==
  \A r \in Rooms : (up[r] /\ infl[r] = <<>>) => mlog[r] = log[r]

AcknowledgedNeverLost ==
  \A c \in Clients : EntryIds(clog[c]) \subseteq EntryIds(log[RoomOf(c)])

ClientLogIsPrefix == \A c \in Clients : IsPrefix(clog[c], log[RoomOf(c)])

OnlyAuthorizedActorsCommit ==
  \A r \in Rooms : \A i \in DOMAIN log[r] : log[r][i].actor = log[r][i].sender

InvalidNeverCommitted ==
  \A r \in Rooms : \A i \in DOMAIN log[r] :
    /\ log[r][i].pay # "bad"
    /\ (log[r][i].pay = "admin" => log[r][i].actor \in Hosts)

DependentCannotWriteWithoutAuthority ==
  \A r \in Rooms : \A i \in DOMAIN log[r] :
    (log[r][i].actor \notin Hosts /\ log[r][i].actor # "system") => log[r][i].viaAuth

RoomIsolation ==
  /\ \A r \in Rooms : \A i \in DOMAIN log[r] : log[r][i].room = r
  /\ \A c \in Clients : \A i \in DOMAIN clog[c] : clog[c][i].room = RoomOf(c)

SystemIdsNeverClientCommitted ==
  \A r \in Rooms : \A i \in DOMAIN log[r] :
    log[r][i].id \in SystemIds => log[r][i].actor = "system"

StaleVersionIgnored == \A r \in Rooms : \A i \in DOMAIN log[r] : log[r][i].ver = 1

VerdictStable == \A m \in net : m.t = "rejected" => ~m.contra

EventuallyDecided ==
  \A c \in LiveClients : \A id \in {<<d, 1>> : d \in Clients} : (id \in PendIds(c)) ~> (id \notin PendIds(c))

EventuallyConverged ==
  <>[](\A c \in LiveClients : conn[c] /\ clog[c] = log[RoomOf(c)])

=============================================================================
