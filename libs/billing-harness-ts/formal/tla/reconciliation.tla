--------------------------- MODULE reconciliation ---------------------------
EXTENDS Naturals, FiniteSets, TLC

CONSTANTS
  NumAccounts, Reconcilers, NoOne, MaxVer, MaxFaults,
  Notifications, ScanEnabled, ClientModelled, Commands,
  NotifyInstalls, CursorFirst, VolatileObligations, NoFence, CompleteFirst

ASSUME NumAccounts \in Nat \ {0} /\ MaxVer \in Nat \ {0} /\ MaxFaults \in Nat
ASSUME NoOne \notin Reconcilers

VARIABLES
  hist, aver, clock, up, inbox,
  local, newest, job, owed, acceptVer,
  rec, mem, cursor, page, covered,
  client, intent, keyUsed, effects, fc, act

provider == <<hist, aver, clock, up, keyUsed, effects>>
durable == <<local, job, cursor, intent, client>>
ghosts == <<newest, owed, acceptVer, covered>>
volatile == <<rec, mem, page>>
vars == <<provider, inbox, durable, ghosts, volatile, fc, act>>
viewVars == <<provider, inbox, durable, ghosts, volatile, fc>>
absVars == <<hist, aver, clock, local>>

Perms == Permutations(Reconcilers)
Max(x, y) == IF x > y THEN x ELSE y

Accounts == 1..NumAccounts
Versions == 0..MaxVer
Statuses == {"none", "active", "ended"}
Entitling == {"active"}
Phases == {"idle", "claimed", "read", "commit"}
Holders == Reconcilers \cup {NoOne}

Entry == [st : Statuses, period : Versions]
Projection == [st : Statuses, period : Versions, ver : Versions]
Blank == [st |-> "none", period |-> 0]
Idle == [ph |-> "idle", a |-> 0, rv |-> 0]
FreeJob == [pending |-> FALSE, dirty |-> FALSE, holder |-> NoOne]

Snap(a, v) == [st |-> hist[a][v].st, period |-> hist[a][v].period, ver |-> v]
Auth(a) == hist[a][aver[a]]
Listed(a) == aver[a] > 0

Grants(a) == local[a].st \in Entitling /\ local[a].period = clock[a]
Stale(a) == local[a].st \in Entitling /\ local[a].period < clock[a]
Revoked(a) == local[a].st \notin Entitling
Supports(a, v) == hist[a][v].st \in Entitling /\ hist[a][v].period = clock[a]
ClientGrants(a) == client[a].st \in Entitling /\ client[a].period = clock[a]
Converged(a) == local[a] = Snap(a, aver[a])

Act(k, r, a, v) == [k |-> k, r |-> r, a |-> a, v |-> v]

AcceptJob(j, a) == [j EXCEPT ![a].pending = TRUE, ![a].dirty = TRUE]

Init ==
  /\ hist = [a \in Accounts |-> [v \in Versions |-> Blank]]
  /\ aver = [a \in Accounts |-> 0]
  /\ clock = [a \in Accounts |-> 0]
  /\ up = TRUE
  /\ inbox = {}
  /\ local = [a \in Accounts |-> Snap(a, 0)]
  /\ newest = [a \in Accounts |-> 0]
  /\ job = [a \in Accounts |-> FreeJob]
  /\ owed = {}
  /\ acceptVer = [a \in Accounts |-> 0]
  /\ rec = [r \in Reconcilers |-> Idle]
  /\ mem = {}
  /\ cursor = 0
  /\ page = 0
  /\ covered = {}
  /\ client = [a \in Accounts |-> Snap(a, 0)]
  /\ intent = [a \in Accounts |-> "none"]
  /\ keyUsed = [a \in Accounts |-> FALSE]
  /\ effects = [a \in Accounts |-> 0]
  /\ fc = 0
  /\ act = Act("init", NoOne, 0, 0)

Publish(a, entry, tick) ==
  LET v == aver[a] + 1
  IN /\ hist' = [hist EXCEPT ![a][v] = entry]
     /\ aver' = [aver EXCEPT ![a] = v]
     /\ clock' = IF tick THEN [clock EXCEPT ![a] = @ + 1] ELSE clock
     /\ inbox' = IF Notifications THEN inbox \cup {<<a, v>>} ELSE inbox

ProviderChange(a) ==
  /\ aver[a] < MaxVer
  /\ \/ /\ Auth(a).st \in {"none", "ended"}
        /\ Publish(a, [st |-> "active", period |-> clock[a]], FALSE)
        /\ act' = Act("subscribe", NoOne, a, aver[a] + 1)
     \/ /\ Auth(a).st = "active"
        /\ Publish(a, [st |-> "ended", period |-> clock[a]], FALSE)
        /\ act' = Act("cancel", NoOne, a, aver[a] + 1)
     \/ /\ Auth(a).st = "active"
        /\ \E st \in {"active", "ended"} :
             /\ Publish(a, [st |-> st, period |-> clock[a] + 1], TRUE)
             /\ act' = Act(IF st = "active" THEN "renew" ELSE "lapse", NoOne, a, aver[a] + 1)
  /\ UNCHANGED <<up, keyUsed, effects, durable, ghosts, volatile, fc>>

Outage ==
  /\ up /\ fc < MaxFaults
  /\ up' = FALSE /\ fc' = fc + 1
  /\ act' = Act("outage", NoOne, 0, 0)
  /\ UNCHANGED <<hist, aver, clock, keyUsed, effects, inbox, durable, ghosts, volatile>>

Recover ==
  /\ ~up
  /\ up' = TRUE
  /\ act' = Act("recover", NoOne, 0, 0)
  /\ UNCHANGED <<hist, aver, clock, keyUsed, effects, inbox, durable, ghosts, volatile, fc>>

DropNotification(n) ==
  /\ n \in inbox
  /\ inbox' = inbox \ {n}
  /\ act' = Act("drop", NoOne, n[1], n[2])
  /\ UNCHANGED <<provider, durable, ghosts, volatile, fc>>

Deliver(n, keep) ==
  LET a == n[1]
  IN /\ n \in inbox
     /\ keep => fc < MaxFaults
     /\ inbox' = IF keep THEN inbox ELSE inbox \ {n}
     /\ fc' = IF keep THEN fc + 1 ELSE fc
     /\ act' = Act("deliver", NoOne, a, n[2])
     /\ IF NotifyInstalls
          THEN /\ local' = [local EXCEPT ![a] = Snap(a, n[2])]
               /\ UNCHANGED <<job, owed, acceptVer, mem>>
        ELSE IF VolatileObligations
          THEN /\ mem' = mem \cup {a}
               /\ owed' = owed \cup {a}
               /\ acceptVer' = [acceptVer EXCEPT ![a] = aver[a]]
               /\ UNCHANGED <<local, job>>
        ELSE /\ job' = AcceptJob(job, a)
             /\ owed' = owed \cup {a}
             /\ acceptVer' = [acceptVer EXCEPT ![a] = aver[a]]
             /\ UNCHANGED <<local, mem>>
     /\ UNCHANGED <<provider, cursor, intent, client, newest, covered, rec, page>>

Promote(a) ==
  /\ a \in mem
  /\ mem' = mem \ {a}
  /\ job' = AcceptJob(job, a)
  /\ act' = Act("promote", NoOne, a, 0)
  /\ UNCHANGED <<provider, inbox, local, cursor, intent, client, ghosts, rec, page, fc>>

MemoryCrash ==
  /\ mem # {} /\ fc < MaxFaults
  /\ mem' = {} /\ fc' = fc + 1
  /\ act' = Act("crash-handler", NoOne, 0, 0)
  /\ UNCHANGED <<provider, inbox, durable, ghosts, rec, page>>

ScanStep ==
  LET a == cursor + 1
  IN /\ ScanEnabled /\ ~CursorFirst
     /\ cursor < NumAccounts
     /\ cursor' = a
     /\ covered' = covered \cup {a}
     /\ IF Listed(a)
          THEN /\ job' = AcceptJob(job, a)
               /\ owed' = owed \cup {a}
               /\ acceptVer' = [acceptVer EXCEPT ![a] = aver[a]]
          ELSE UNCHANGED <<job, owed, acceptVer>>
     /\ act' = Act("scan", NoOne, a, aver[a])
     /\ UNCHANGED <<provider, inbox, local, intent, client, newest, volatile, fc>>

ScanAdvance ==
  /\ ScanEnabled /\ CursorFirst
  /\ cursor < NumAccounts /\ page = 0
  /\ cursor' = cursor + 1 /\ page' = cursor + 1
  /\ act' = Act("scan-advance", NoOne, cursor + 1, 0)
  /\ UNCHANGED <<provider, inbox, local, job, intent, client, ghosts, rec, mem, fc>>

ScanRecord ==
  LET a == page
  IN /\ page # 0
     /\ page' = 0
     /\ covered' = covered \cup {a}
     /\ IF Listed(a)
          THEN /\ job' = AcceptJob(job, a)
               /\ owed' = owed \cup {a}
               /\ acceptVer' = [acceptVer EXCEPT ![a] = aver[a]]
          ELSE UNCHANGED <<job, owed, acceptVer>>
     /\ act' = Act("scan-record", NoOne, a, aver[a])
     /\ UNCHANGED <<provider, inbox, local, cursor, intent, client, newest, rec, mem, fc>>

ScanCrash ==
  /\ page # 0 /\ fc < MaxFaults
  /\ page' = 0 /\ fc' = fc + 1
  /\ act' = Act("crash-scan", NoOne, page, 0)
  /\ UNCHANGED <<provider, inbox, durable, ghosts, rec, mem>>

ScanRestart ==
  /\ ScanEnabled
  /\ cursor = NumAccounts /\ page = 0
  /\ cursor' = 0 /\ covered' = {}
  /\ act' = Act("scan-restart", NoOne, 0, 0)
  /\ UNCHANGED <<provider, inbox, local, job, intent, client, newest, owed, acceptVer, volatile, fc>>

RecheckDue(a) ==
  /\ Stale(a) /\ ~job[a].pending
  /\ job' = AcceptJob(job, a)
  /\ owed' = owed \cup {a}
  /\ acceptVer' = [acceptVer EXCEPT ![a] = aver[a]]
  /\ act' = Act("recheck", NoOne, a, aver[a])
  /\ UNCHANGED <<provider, inbox, local, cursor, intent, client, newest, covered, volatile, fc>>

RequestCancel(a) ==
  /\ Commands
  /\ intent[a] = "none" /\ local[a].st = "active"
  /\ intent' = [intent EXCEPT ![a] = "pending"]
  /\ job' = AcceptJob(job, a)
  /\ owed' = owed \cup {a}
  /\ acceptVer' = [acceptVer EXCEPT ![a] = aver[a]]
  /\ act' = Act("request-cancel", NoOne, a, 0)
  /\ UNCHANGED <<provider, inbox, local, cursor, client, newest, covered, volatile, fc>>

Claim(r, a) ==
  /\ rec[r].ph = "idle"
  /\ job[a].pending /\ job[a].holder = NoOne
  /\ job' = [job EXCEPT ![a].holder = r, ![a].dirty = FALSE]
  /\ rec' = [rec EXCEPT ![r] = [ph |-> "claimed", a |-> a, rv |-> 0]]
  /\ act' = Act("claim", r, a, 0)
  /\ UNCHANGED <<provider, inbox, local, cursor, intent, client, ghosts, mem, page, fc>>

CancelEffect(a) ==
  IF ~keyUsed[a] /\ Auth(a).st = "active" /\ aver[a] < MaxVer
    THEN /\ Publish(a, [st |-> "ended", period |-> clock[a]], FALSE)
         /\ effects' = [effects EXCEPT ![a] = @ + 1]
    ELSE UNCHANGED <<hist, aver, clock, inbox, effects>>

SendCancel(r, lost) ==
  LET a == rec[r].a
  IN /\ Commands
     /\ rec[r].ph = "claimed" /\ intent[a] = "pending" /\ up
     /\ lost => fc < MaxFaults
     /\ CancelEffect(a)
     /\ keyUsed' = [keyUsed EXCEPT ![a] = TRUE]
     /\ IF lost
          THEN /\ rec' = [rec EXCEPT ![r] = Idle]
               /\ job' = IF job[a].holder = r THEN [job EXCEPT ![a].holder = NoOne] ELSE job
               /\ fc' = fc + 1
               /\ UNCHANGED intent
          ELSE /\ intent' = IF job[a].holder = r THEN [intent EXCEPT ![a] = "done"] ELSE intent
               /\ UNCHANGED <<rec, job, fc>>
     /\ act' = Act(IF lost THEN "cancel-lost" ELSE "cancel-sent", r, a, 0)
     /\ UNCHANGED <<up, local, cursor, client, ghosts, mem, page>>

Read(r) ==
  LET a == rec[r].a
  IN /\ rec[r].ph = "claimed" /\ up
     /\ Commands => intent[a] # "pending"
     /\ rec' = [rec EXCEPT ![r].ph = "read", ![r].rv = aver[a]]
     /\ act' = Act("read", r, a, aver[a])
     /\ UNCHANGED <<provider, inbox, durable, ghosts, mem, page, fc>>

ReadFails(r) ==
  LET a == rec[r].a
  IN /\ rec[r].ph = "claimed" /\ ~up
     /\ rec' = [rec EXCEPT ![r] = Idle]
     /\ job' = IF job[a].holder = r THEN [job EXCEPT ![a].holder = NoOne] ELSE job
     /\ act' = Act("read-failed", r, a, 0)
     /\ UNCHANGED <<provider, inbox, local, cursor, intent, client, ghosts, mem, page, fc>>

Install(a, v) ==
  /\ local' = [local EXCEPT ![a] = Snap(a, v)]
  /\ newest' = [newest EXCEPT ![a] = Max(@, v)]

Complete(r, a) ==
  /\ job' = [job EXCEPT ![a] = [pending |-> job[a].dirty, dirty |-> job[a].dirty, holder |-> NoOne]]
  /\ owed' = IF job[a].dirty THEN owed ELSE owed \ {a}

Apply(r) ==
  LET a == rec[r].a
      v == rec[r].rv
      holds == job[a].holder = r
  IN /\ rec[r].ph = "read"
     /\ act' = Act(IF holds \/ NoFence THEN "apply" ELSE "fenced", r, a, v)
     /\ IF ~holds /\ ~NoFence
          THEN /\ rec' = [rec EXCEPT ![r] = Idle]
               /\ UNCHANGED <<local, newest, job, owed>>
        ELSE IF CompleteFirst
          THEN /\ rec' = [rec EXCEPT ![r].ph = "commit"]
               /\ job' = IF holds THEN [job EXCEPT ![a].pending = job[a].dirty] ELSE job
               /\ owed' = IF holds /\ ~job[a].dirty THEN owed \ {a} ELSE owed
               /\ UNCHANGED <<local, newest>>
        ELSE /\ rec' = [rec EXCEPT ![r] = Idle]
             /\ Install(a, v)
             /\ IF holds THEN Complete(r, a) ELSE UNCHANGED <<job, owed>>
     /\ UNCHANGED <<provider, inbox, cursor, intent, client, acceptVer, covered, mem, page, fc>>

Write(r) ==
  LET a == rec[r].a
  IN /\ rec[r].ph = "commit"
     /\ rec' = [rec EXCEPT ![r] = Idle]
     /\ Install(a, rec[r].rv)
     /\ job' = IF job[a].holder = r THEN [job EXCEPT ![a].holder = NoOne] ELSE job
     /\ act' = Act("write", r, a, rec[r].rv)
     /\ UNCHANGED <<provider, inbox, cursor, intent, client, owed, acceptVer, covered, mem, page, fc>>

Crash(r) ==
  /\ rec[r].ph # "idle" /\ fc < MaxFaults
  /\ rec' = [rec EXCEPT ![r] = Idle]
  /\ fc' = fc + 1
  /\ act' = Act("crash", r, rec[r].a, 0)
  /\ UNCHANGED <<provider, inbox, durable, ghosts, mem, page>>

Orphaned(a) ==
  LET h == job[a].holder
  IN h # NoOne /\ (rec[h].ph = "idle" \/ rec[h].a # a)

ExpireLease(a) ==
  /\ job[a].holder # NoOne
  /\ Orphaned(a) \/ fc < MaxFaults
  /\ fc' = IF Orphaned(a) THEN fc ELSE fc + 1
  /\ job' = [job EXCEPT ![a].holder = NoOne]
  /\ act' = Act("lease-expired", job[a].holder, a, 0)
  /\ UNCHANGED <<provider, inbox, local, cursor, intent, client, ghosts, volatile>>

ExpireOrphan(a) == Orphaned(a) /\ ExpireLease(a)

ClientSync(a) ==
  /\ ClientModelled
  /\ client[a] # local[a]
  /\ client' = [client EXCEPT ![a] = local[a]]
  /\ act' = Act("client-sync", NoOne, a, local[a].ver)
  /\ UNCHANGED <<provider, inbox, local, job, cursor, intent, ghosts, volatile, fc>>

Next ==
  \/ \E a \in Accounts :
       \/ ProviderChange(a) \/ Promote(a) \/ RecheckDue(a) \/ RequestCancel(a)
       \/ ExpireLease(a) \/ ClientSync(a)
  \/ \E n \in inbox : DropNotification(n) \/ \E keep \in BOOLEAN : Deliver(n, keep)
  \/ Outage \/ Recover \/ MemoryCrash
  \/ ScanStep \/ ScanAdvance \/ ScanRecord \/ ScanCrash \/ ScanRestart
  \/ \E r \in Reconcilers :
       \/ \E a \in Accounts : Claim(r, a)
       \/ \E lost \in BOOLEAN : SendCancel(r, lost)
       \/ Read(r) \/ ReadFails(r) \/ Apply(r) \/ Write(r) \/ Crash(r)

Spec == Init /\ [][Next]_vars

Fairness ==
  /\ \A r \in Reconcilers :
       /\ WF_vars(\E a \in Accounts : Claim(r, a))
       /\ WF_vars(SendCancel(r, FALSE))
       /\ WF_vars(Read(r))
       /\ WF_vars(ReadFails(r))
       /\ WF_vars(Apply(r))
       /\ WF_vars(Write(r))
  /\ WF_vars(ScanStep) /\ WF_vars(ScanAdvance) /\ WF_vars(ScanRecord) /\ WF_vars(ScanRestart)
  /\ WF_vars(Recover)
  /\ \A a \in Accounts : WF_vars(ExpireOrphan(a)) /\ WF_vars(Promote(a)) /\ WF_vars(ClientSync(a))

QueueFairness == \A a \in Accounts : SF_vars(\E r \in Reconcilers : Claim(r, a))

FairSpec == Spec /\ Fairness /\ QueueFairness

AnyJobSpec == Spec /\ Fairness

TypeOK ==
  /\ hist \in [Accounts -> [Versions -> Entry]]
  /\ aver \in [Accounts -> Versions]
  /\ clock \in [Accounts -> Versions]
  /\ up \in BOOLEAN
  /\ inbox \subseteq (Accounts \X (1..MaxVer))
  /\ local \in [Accounts -> Projection]
  /\ newest \in [Accounts -> Versions]
  /\ job \in [Accounts -> [pending : BOOLEAN, dirty : BOOLEAN, holder : Holders]]
  /\ owed \subseteq Accounts
  /\ acceptVer \in [Accounts -> Versions]
  /\ rec \in [Reconcilers -> [ph : Phases, a : 0..NumAccounts, rv : Versions]]
  /\ mem \subseteq Accounts
  /\ cursor \in 0..NumAccounts
  /\ page \in 0..NumAccounts
  /\ covered \subseteq Accounts
  /\ client \in [Accounts -> Projection]
  /\ intent \in [Accounts -> {"none", "pending", "done"}]
  /\ keyUsed \in [Accounts -> BOOLEAN]
  /\ effects \in [Accounts -> 0..MaxVer]
  /\ fc \in 0..MaxFaults

LocalIsNewestRead == \A a \in Accounts : local[a] = Snap(a, newest[a])

NoUnsupportedGrant == \A a \in Accounts : Grants(a) => Supports(a, newest[a])

ReadsNeverAhead == \A a \in Accounts : newest[a] <= aver[a] /\ local[a].ver <= aver[a]

StaleNeitherGrantsNorRevokes == \A a \in Accounts : Stale(a) => (~Grants(a) /\ ~Revoked(a))

ClientIsSupported ==
  \A a \in Accounts :
    /\ client[a] = Snap(a, client[a].ver)
    /\ client[a].ver <= newest[a]
    /\ ClientGrants(a) => Supports(a, client[a].ver)

Recoverability == \A a \in owed : job[a].pending \/ a \in mem

ScanNeverSkips == \A i \in 1..cursor : i \in covered \/ i = page

CrashConsistent ==
  \A a \in Accounts :
    (~job[a].pending /\ job[a].holder = NoOne) => local[a].ver >= acceptVer[a]

ExternalAtMostOnce == \A a \in Accounts : effects[a] <= 1

OnlyReadsInstall ==
  [][\A a \in Accounts :
       local'[a] # local[a] => (act'.k \in {"apply", "write"} /\ act'.a = a)]_vars

VersionMonotone == [][\A a \in Accounts : local'[a].ver >= local[a].ver]_vars

ReapplyIsNoop ==
  [][(act'.k = "apply" /\ act'.v = local[act'.a].ver) => local' = local]_vars

AuthorityOnlyNext ==
  \/ local' = local
  \/ /\ hist' = hist /\ aver' = aver /\ clock' = clock
     /\ \E a \in Accounts, v \in Versions :
          /\ local[a].ver <= v /\ v <= aver[a]
          /\ local' = [local EXCEPT ![a] = Snap(a, v)]

AuthorityOnly ==
  /\ \A a \in Accounts : local[a] = Snap(a, 0)
  /\ [][AuthorityOnlyNext]_absVars

ConvergesEventually == \A a \in Accounts : <>[]Converged(a)

StaleResolves == \A a \in Accounts : Stale(a) ~> ~Stale(a)

ClientConverges == ClientModelled => \A a \in Accounts : <>[](client[a] = Snap(a, aver[a]))

CommandsSettle == \A a \in Accounts : intent[a] = "pending" ~> intent[a] = "done"

NeverStale == \A a \in Accounts : ~Stale(a)
NeverFenced == ~(act.k = "fenced" /\ local[act.a].ver > act.v)
NeverLostResponse == act.k # "cancel-lost"
NeverConvergedAtLastVersion ==
  ~(\E a \in Accounts : aver[a] = MaxVer /\ Converged(a) /\ act.k = "apply")
NeverRenewalInstalled ==
  ~(\E a \in Accounts : Grants(a) /\ local[a].period > 0 /\ act.k = "apply")

=============================================================================
