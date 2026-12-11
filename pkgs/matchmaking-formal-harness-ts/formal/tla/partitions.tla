----------------------------- MODULE partitions -----------------------------
(***************************************************************************)
(* The generic Matchmaker's tick path (runMatchPassesAcrossPartitions):    *)
(* tick only visits partitions listed live in matchmaking_active_partitions *)
(* and ends by pruning partitions with no waiting search. begin re-lists a  *)
(* partition (insertSearch's upsert clears deleted_at) in the same          *)
(* transaction that inserts the search.                                     *)
(*                                                                          *)
(* PruneInTransaction = FALSE is the shipped prune before this change: one  *)
(* autocommit UPDATE under READ COMMITTED. Its NOT EXISTS sub-select reads  *)
(* the statement snapshot; when it waits on a row lock held by a begin, the *)
(* re-check after that begin commits only re-reads the partition row        *)
(* (deleted_at IS NULL), not the waiting table.                             *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS Parts, Searches, Pickers, MaxLeaves, PruneInTransaction

VARIABLES part, state, active, prune, candidates, picks, leaves

vars == <<part, state, active, prune, candidates, picks, leaves>>

AnyPart == CHOOSE q \in Parts : TRUE
Waiting(q) == \E s \in Searches : state[s] = "live" /\ part[s] = q

Init ==
  /\ part = [s \in Searches |-> AnyPart]
  /\ state = [s \in Searches |-> "unused"]
  /\ active = [q \in Parts |-> FALSE]
  /\ prune = "idle"
  /\ candidates = {}
  /\ picks = 0
  /\ leaves = 0

(* SearchCommands.begin: lockPartition, insertSearch (upsert clears       *)
(* deleted_at), insert the waiting row; one SERIALIZABLE transaction.     *)
Begin(s, q) ==
  /\ state[s] = "unused"
  /\ part' = [part EXCEPT ![s] = q]
  /\ state' = [state EXCEPT ![s] = "live"]
  /\ active' = [active EXCEPT ![q] = TRUE]
  /\ UNCHANGED <<prune, candidates, picks, leaves>>

Leave(s) ==
  /\ leaves < MaxLeaves
  /\ state[s] = "live"
  /\ state' = [state EXCEPT ![s] = "ended"]
  /\ leaves' = leaves + 1
  /\ UNCHANGED <<part, active, prune, candidates, picks>>

(* A match pass over a listed partition takes two waiting searches.       *)
Match(q) ==
  /\ picks < Pickers
  /\ active[q]
  /\ \E s1, s2 \in Searches :
       /\ s1 # s2
       /\ state[s1] = "live" /\ state[s2] = "live"
       /\ part[s1] = q /\ part[s2] = q
       /\ state' = [state EXCEPT ![s1] = "matched", ![s2] = "matched"]
  /\ picks' = picks + 1
  /\ UNCHANGED <<part, active, prune, candidates, leaves>>

Empty == {q \in Parts : active[q] /\ ~Waiting(q)}

(* prunePartitionsQuery in one SERIALIZABLE transaction: read and write   *)
(* land together, as in some serial order.                                 *)
PruneAtomic ==
  /\ PruneInTransaction
  /\ prune = "idle"
  /\ active' = [q \in Parts |-> IF q \in Empty THEN FALSE ELSE active[q]]
  /\ UNCHANGED <<part, state, prune, candidates, picks, leaves>>

(* The autocommit statement: the snapshot picks the empty partitions ...  *)
PruneScan ==
  /\ ~PruneInTransaction
  /\ prune = "idle"
  /\ candidates' = Empty
  /\ prune' = "scanned"
  /\ UNCHANGED <<part, state, active, picks, leaves>>

(* ... and the update, after any row lock it waited on, re-checks only    *)
(* the partition row's own deleted_at.                                    *)
PruneApply ==
  /\ prune = "scanned"
  /\ active' = [q \in Parts |-> IF q \in candidates /\ active[q] THEN FALSE
                                ELSE active[q]]
  /\ prune' = "idle"
  /\ candidates' = {}
  /\ UNCHANGED <<part, state, picks, leaves>>

Next ==
  \/ \E s \in Searches, q \in Parts : Begin(s, q)
  \/ \E s \in Searches : Leave(s)
  \/ \E q \in Parts : Match(q)
  \/ PruneAtomic \/ PruneScan \/ PruneApply

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ state \in [Searches -> {"unused", "live", "ended", "matched"}]
  /\ active \in [Parts -> BOOLEAN]
  /\ prune \in {"idle", "scanned"}
  /\ candidates \subseteq Parts

(* Every waiting search sits in a partition that tick will visit; else it *)
(* waits until someone else happens to begin in the same partition.       *)
ListedWhileWaiting == \A q \in Parts : Waiting(q) => active[q]

=============================================================================
