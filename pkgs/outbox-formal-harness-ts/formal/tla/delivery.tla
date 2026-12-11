------------------------------ MODULE delivery ------------------------------
EXTENDS Naturals, FiniteSets, TLC

CONSTANTS Workers, Deliveries, Prepared,
          MaxCrashes, MaxStalls, MaxFails, MaxConflicts, MaxRescheduleFails, MaxThrows,
          InPlaceRetries,
          LeaseRechecks, LeaseExpires, LockToken, LockProcessed, LockAttempts, LockDue,
          RescheduleToken, ReleaseToken, ResetPerAttempt

NoClaim == [d |-> "none", tk |-> 0, att |-> 0]

VARIABLES processed, due, tok, gen, expired, attempts,
          pc, snap, claims, cur, obs, tries,
          committed, invoked, prepares, post,
          staleCommit, staleWrite, stolen, earlyRun,
          crashes, stalls, fails, conflicts, rfails, throws

rowVars == <<processed, due, tok, gen, expired, attempts>>
workerVars == <<pc, snap, claims, cur, obs, tries>>
ghostVars == <<committed, invoked, prepares, post, staleCommit, staleWrite, stolen, earlyRun>>
budgetVars == <<crashes, stalls, fails, conflicts, rfails, throws>>
vars == <<rowVars, workerVars, ghostVars, budgetVars>>

Phases == {"idle", "lease", "pick", "prepare", "tx", "post", "resched", "release"}

TypeOK ==
  /\ processed \in [Deliveries -> BOOLEAN] /\ due \in [Deliveries -> BOOLEAN]
  /\ tok \in [Deliveries -> Nat] /\ gen \in [Deliveries -> Nat]
  /\ expired \in [Deliveries -> BOOLEAN] /\ attempts \in [Deliveries -> Nat]
  /\ pc \in [Workers -> Phases] /\ snap \in [Workers -> SUBSET Deliveries]
  /\ obs \in [Workers -> Nat] /\ tries \in [Workers -> 0..InPlaceRetries]
  /\ \A w \in Workers : \A c \in claims[w] : c.d \in Deliveries
  /\ committed \in [Deliveries -> Nat] /\ post \in [Deliveries -> Nat]

Init ==
  /\ processed = [d \in Deliveries |-> FALSE] /\ due = [d \in Deliveries |-> TRUE]
  /\ tok = [d \in Deliveries |-> 0] /\ gen = [d \in Deliveries |-> 0]
  /\ expired = [d \in Deliveries |-> FALSE] /\ attempts = [d \in Deliveries |-> 0]
  /\ pc = [w \in Workers |-> "idle"] /\ snap = [w \in Workers |-> {}]
  /\ claims = [w \in Workers |-> {}] /\ cur = [w \in Workers |-> NoClaim]
  /\ obs = [w \in Workers |-> 0] /\ tries = [w \in Workers |-> 0]
  /\ committed = [d \in Deliveries |-> 0] /\ invoked = [d \in Deliveries |-> 0]
  /\ prepares = [d \in Deliveries |-> 0] /\ post = [d \in Deliveries |-> 0]
  /\ staleCommit = FALSE /\ staleWrite = FALSE /\ stolen = FALSE /\ earlyRun = FALSE
  /\ crashes = 0 /\ stalls = 0 /\ fails = 0 /\ conflicts = 0 /\ rfails = 0 /\ throws = 0

Unleased(d) == tok[d] = 0 \/ (LeaseExpires /\ expired[d])

Candidates == {d \in Deliveries : ~processed[d] /\ due[d] /\ Unleased(d)}

Held(w) == IF pc[w] \in {"idle", "lease"} THEN {} ELSE claims[w] \cup (IF cur[w] = NoClaim THEN {} ELSE {cur[w]})

LiveHolder(d) == \E w \in Workers : \E c \in Held(w) : c.d = d /\ c.tk = tok[d]

Current(c) == tok[c.d] = c.tk

Locked(c) ==
  /\ ~LockToken \/ tok[c.d] = c.tk
  /\ ~LockAttempts \/ attempts[c.d] = c.att
  /\ ~LockProcessed \/ ~processed[c.d]
  /\ ~LockDue \/ due[c.d]

FailRow(d) ==
  /\ attempts' = [attempts EXCEPT ![d] = @ + 1]
  /\ due' = [due EXCEPT ![d] = FALSE]
  /\ tok' = [tok EXCEPT ![d] = 0]

Snapshot(w) ==
  /\ pc[w] = "idle"
  /\ \E s \in (SUBSET Candidates) \ {{}} : snap' = [snap EXCEPT ![w] = s]
  /\ pc' = [pc EXCEPT ![w] = "lease"]
  /\ UNCHANGED <<rowVars, claims, cur, obs, tries, ghostVars, budgetVars>>

LeaseUpdate(w) ==
  /\ pc[w] = "lease"
  /\ LET won == {d \in snap[w] : ~LeaseRechecks \/ Unleased(d)}
     IN /\ gen' = [d \in Deliveries |-> IF d \in won THEN gen[d] + 1 ELSE gen[d]]
        /\ tok' = [d \in Deliveries |-> IF d \in won THEN gen[d] + 1 ELSE tok[d]]
        /\ expired' = [d \in Deliveries |-> IF d \in won THEN FALSE ELSE expired[d]]
        /\ claims' = [claims EXCEPT ![w] = {[d |-> d, tk |-> gen[d] + 1, att |-> attempts[d]] : d \in won}]
        /\ pc' = [pc EXCEPT ![w] = IF won = {} THEN "idle" ELSE "pick"]
        /\ stolen' = (stolen \/ \E d \in won : LiveHolder(d) /\ ~expired[d])
  /\ snap' = [snap EXCEPT ![w] = {}]
  /\ UNCHANGED <<processed, due, attempts, cur, obs, tries,
                 committed, invoked, prepares, post, staleCommit, staleWrite, earlyRun, budgetVars>>

Pick(w) ==
  /\ pc[w] = "pick"
  /\ IF claims[w] = {}
       THEN /\ pc' = [pc EXCEPT ![w] = "idle"] /\ cur' = [cur EXCEPT ![w] = NoClaim]
            /\ UNCHANGED claims
       ELSE \E c \in claims[w] :
              /\ cur' = [cur EXCEPT ![w] = c]
              /\ claims' = [claims EXCEPT ![w] = @ \ {c}]
              /\ pc' = [pc EXCEPT ![w] = IF c.d \in Prepared THEN "prepare" ELSE "tx"]
  /\ tries' = [tries EXCEPT ![w] = 0]
  /\ UNCHANGED <<rowVars, snap, obs, ghostVars, budgetVars>>

Prepare(w) ==
  /\ pc[w] = "prepare"
  /\ LET c == cur[w] IN
     /\ prepares' = [prepares EXCEPT ![c.d] = @ + 1]
     /\ \/ /\ pc' = [pc EXCEPT ![w] = "tx"]
           /\ UNCHANGED <<rowVars, staleWrite, fails, conflicts>>
        \/ /\ fails < MaxFails /\ fails' = fails + 1
           /\ IF Locked(c)
                THEN /\ FailRow(c.d)
                     /\ staleWrite' = (staleWrite \/ ~Current(c))
                ELSE UNCHANGED <<attempts, due, tok, staleWrite>>
           /\ pc' = [pc EXCEPT ![w] = "pick"]
           /\ UNCHANGED <<processed, gen, expired, conflicts>>
        \/ /\ conflicts < MaxConflicts /\ conflicts' = conflicts + 1
           /\ pc' = [pc EXCEPT ![w] = "resched"]
           /\ UNCHANGED <<rowVars, staleWrite, fails>>
  /\ UNCHANGED <<snap, claims, cur, obs, tries, committed, invoked, post,
                 staleCommit, stolen, earlyRun, crashes, stalls, rfails, throws>>

Tx(w) ==
  /\ pc[w] = "tx"
  /\ LET c == cur[w]
         carried == IF ResetPerAttempt THEN 0 ELSE obs[w]
     IN IF ~Locked(c)
          THEN /\ obs' = [obs EXCEPT ![w] = carried]
               /\ pc' = [pc EXCEPT ![w] = "post"]
               /\ UNCHANGED <<rowVars, tries, committed, invoked, staleCommit, staleWrite,
                              earlyRun, fails, conflicts>>
          ELSE
            /\ invoked' = [invoked EXCEPT ![c.d] = @ + 1]
            /\ earlyRun' = (earlyRun \/ ~due[c.d])
            /\ \/ /\ processed' = [processed EXCEPT ![c.d] = TRUE]
                  /\ tok' = [tok EXCEPT ![c.d] = 0]
                  /\ committed' = [committed EXCEPT ![c.d] = @ + 1]
                  /\ staleCommit' = (staleCommit \/ ~Current(c))
                  /\ obs' = [obs EXCEPT ![w] = carried + 1]
                  /\ pc' = [pc EXCEPT ![w] = "post"]
                  /\ UNCHANGED <<due, gen, expired, attempts, tries, staleWrite, fails, conflicts>>
               \/ /\ fails < MaxFails /\ fails' = fails + 1
                  /\ FailRow(c.d)
                  /\ staleWrite' = (staleWrite \/ ~Current(c))
                  /\ obs' = [obs EXCEPT ![w] = carried]
                  /\ pc' = [pc EXCEPT ![w] = "post"]
                  /\ UNCHANGED <<processed, gen, expired, tries, committed, staleCommit, conflicts>>
               \/ /\ conflicts < MaxConflicts /\ conflicts' = conflicts + 1
                  /\ \E pushed \in BOOLEAN :
                       IF tries[w] < InPlaceRetries
                         THEN /\ tries' = [tries EXCEPT ![w] = @ + 1]
                              /\ obs' = [obs EXCEPT ![w] = carried + (IF pushed THEN 1 ELSE 0)]
                              /\ UNCHANGED pc
                         ELSE /\ obs' = [obs EXCEPT ![w] = 0]
                              /\ pc' = [pc EXCEPT ![w] = "resched"]
                              /\ UNCHANGED tries
                  /\ UNCHANGED <<rowVars, committed, staleCommit, staleWrite, fails>>
  /\ UNCHANGED <<snap, claims, cur, prepares, post, stolen, crashes, stalls, rfails, throws>>

Post(w) ==
  /\ pc[w] = "post"
  /\ LET c == cur[w] IN
     \/ /\ post' = [post EXCEPT ![c.d] = @ + obs[w]]
        /\ pc' = [pc EXCEPT ![w] = "pick"]
        /\ UNCHANGED throws
     \/ /\ throws < MaxThrows /\ throws' = throws + 1
        /\ pc' = [pc EXCEPT ![w] = "release"]
        /\ UNCHANGED post
  /\ obs' = [obs EXCEPT ![w] = 0]
  /\ UNCHANGED <<rowVars, snap, claims, cur, tries, committed, invoked, prepares,
                 staleCommit, staleWrite, stolen, earlyRun, crashes, stalls, fails, conflicts, rfails>>

RescheduleGuard(c) ==
  /\ ~RescheduleToken \/ tok[c.d] = c.tk
  /\ attempts[c.d] = c.att /\ ~processed[c.d] /\ due[c.d]

Reschedule(w) ==
  /\ pc[w] = "resched"
  /\ LET c == cur[w] IN
     \/ /\ IF RescheduleGuard(c)
             THEN /\ due' = [due EXCEPT ![c.d] = FALSE]
                  /\ tok' = [tok EXCEPT ![c.d] = 0]
                  /\ staleWrite' = (staleWrite \/ ~Current(c))
             ELSE UNCHANGED <<due, tok, staleWrite>>
        /\ pc' = [pc EXCEPT ![w] = "pick"]
        /\ UNCHANGED rfails
     \/ /\ rfails < MaxRescheduleFails /\ rfails' = rfails + 1
        /\ pc' = [pc EXCEPT ![w] = "release"]
        /\ UNCHANGED <<due, tok, staleWrite>>
  /\ UNCHANGED <<processed, gen, expired, attempts, snap, claims, cur, obs, tries,
                 committed, invoked, prepares, post, staleCommit, stolen, earlyRun,
                 crashes, stalls, fails, conflicts, throws>>

Releasable(c) == (~ReleaseToken \/ tok[c.d] = c.tk) /\ ~processed[c.d]

Release(w) ==
  /\ pc[w] = "release"
  /\ LET rest == claims[w] \cup {cur[w]}
         freed == {c \in rest : Releasable(c)}
     IN /\ tok' = [d \in Deliveries |-> IF \E c \in freed : c.d = d THEN 0 ELSE tok[d]]
        /\ staleWrite' = (staleWrite \/ \E c \in freed : ~Current(c))
  /\ pc' = [pc EXCEPT ![w] = "idle"]
  /\ claims' = [claims EXCEPT ![w] = {}]
  /\ cur' = [cur EXCEPT ![w] = NoClaim]
  /\ UNCHANGED <<processed, due, gen, expired, attempts, snap, obs, tries,
                 committed, invoked, prepares, post, staleCommit, stolen, earlyRun, budgetVars>>

Crash(w) ==
  /\ pc[w] # "idle" /\ crashes < MaxCrashes
  /\ crashes' = crashes + 1
  /\ pc' = [pc EXCEPT ![w] = "idle"]
  /\ snap' = [snap EXCEPT ![w] = {}]
  /\ claims' = [claims EXCEPT ![w] = {}]
  /\ cur' = [cur EXCEPT ![w] = NoClaim]
  /\ obs' = [obs EXCEPT ![w] = 0]
  /\ tries' = [tries EXCEPT ![w] = 0]
  /\ UNCHANGED <<rowVars, ghostVars, stalls, fails, conflicts, rfails, throws>>

Expire(d) ==
  /\ tok[d] # 0 /\ ~expired[d]
  /\ LiveHolder(d) => stalls < MaxStalls
  /\ stalls' = IF LiveHolder(d) THEN stalls + 1 ELSE stalls
  /\ expired' = [expired EXCEPT ![d] = TRUE]
  /\ UNCHANGED <<processed, due, tok, gen, attempts, workerVars, ghostVars,
                 crashes, fails, conflicts, rfails, throws>>

Backoff(d) ==
  /\ ~due[d]
  /\ due' = [due EXCEPT ![d] = TRUE]
  /\ UNCHANGED <<processed, tok, gen, expired, attempts, workerVars, ghostVars, budgetVars>>

Step(w) ==
  \/ Snapshot(w) \/ LeaseUpdate(w) \/ Pick(w) \/ Prepare(w) \/ Tx(w)
  \/ Post(w) \/ Reschedule(w) \/ Release(w)

Next ==
  \/ \E w \in Workers : Step(w) \/ Crash(w)
  \/ \E d \in Deliveries : Expire(d) \/ Backoff(d)

Spec == Init /\ [][Next]_vars

FairSpec ==
  /\ Spec
  /\ \A w \in Workers : WF_vars(Step(w))
  /\ \A d \in Deliveries : WF_vars(Backoff(d)) /\ WF_vars(Expire(d))

AtMostOnce == \A d \in Deliveries : committed[d] <= 1
StaleHolderNeverCompletes == ~staleCommit
StaleHolderNeverWrites == ~staleWrite
NoLeaseStolen == ~stolen
RunsOnlyWhenDue == ~earlyRun
PostCommitOnce == \A d \in Deliveries : post[d] <= committed[d]
ProcessedOnlyByHandler == \A d \in Deliveries : processed[d] => committed[d] = 1

HandlerInvokedOnce == \A d \in Deliveries : invoked[d] <= 1
PrepareOnce == \A d \in Deliveries : prepares[d] <= 1

AllDelivered == \A d \in Deliveries : <>processed[d]

ProcSymmetry == Permutations(Workers)
=============================================================================
