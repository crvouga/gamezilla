import roomproofs.model

namespace roomproofs

variable {S C E : Type}

def hasAuthority (cs : List Conn) : Bool :=
  cs.any fun c => decide (c.view = View.authority)

def canWrite (cs : List Conn) (c : Conn) : Bool :=
  match c.view with
  | .full => true
  | .authority => true
  | .dependent => hasAuthority cs
  | .dependentRead => hasAuthority cs
  | .presence => false

def findConn (cs : List Conn) (id : Nat) : Option Conn :=
  cs.find? fun c => c.id == id

def stamp (now actor : Nat) (fc : Bool) : Nat → List E → List (Entry E)
  | _, [] => []
  | base, e :: es => ⟨base + 1, e, actor, now, fc⟩ :: stamp now actor fc (base + 1) es

def setOutcome (d : Nat → Option (Outcome E)) (k : Nat) (o : Outcome E) :
    Nat → Option (Outcome E) :=
  fun j => if j = k then some o else d j

def storageCommit (st : Store E) (cid : Nat) (es : List (Entry E)) : Store E :=
  match st.dedup cid with
  | some _ => st
  | none => ⟨st.log ++ es, setOutcome st.dedup cid (Outcome.committed es)⟩

def commit (g : Game S C E) (s : Server S E) (now cid actor : Nat) (fc : Bool)
    (evs : List E) : Server S E :=
  { s with
    store := storageCommit s.store cid (stamp now actor fc s.store.log.length evs)
    state := evs.foldl g.reduce s.state }

def record (s : Server S E) (cid code : Nat) : Server S E :=
  { s with store := { s.store with dedup := setOutcome s.store.dedup cid (Outcome.rejected code) } }

def decideFresh (g : Game S C E) (s : Server S E) (now cid actor : Nat) (fc : Bool)
    (payload : C) : Server S E × Reply E :=
  if g.authorized actor payload = false then (record s cid 1, Reply.rejected 1)
  else
    match g.handle s.state payload actor with
    | none => (record s cid 2, Reply.rejected 2)
    | some [] => (s, Reply.refused)
    | some (e :: es) =>
      (commit g s now cid actor fc (e :: es),
        Reply.committed (stamp now actor fc s.store.log.length (e :: es)))

def clientGate (guard : Bool) (claimed actor cid : Nat) : Bool :=
  (claimed != actor) || (guard && !isClientId cid)

def clientCommandG (g : Game S C E) (guard : Bool) (s : Server S E)
    (now conn claimed cid _submittedTs : Nat) (payload : C) : Server S E × Reply E :=
  match findConn s.conns conn with
  | none => (s, Reply.ignored)
  | some c =>
    if clientGate guard claimed c.actor cid = true then (s, Reply.ignored)
    else if c.view = View.presence then (s, Reply.refused)
    else
      match s.store.dedup cid with
      | some o => (s, Reply.replay o)
      | none =>
        if canWrite s.conns c = false then (s, Reply.refused)
        else decideFresh g s now cid c.actor true payload

def clientCommand (g : Game S C E) (s : Server S E)
    (now conn claimed cid submittedTs : Nat) (payload : C) : Server S E × Reply E :=
  clientCommandG g true s now conn claimed cid submittedTs payload

def injectCommand (g : Game S C E) (s : Server S E) (now identity cid : Nat)
    (payload : C) : Server S E × Reply E :=
  if isTrustedId cid = false then (s, Reply.ignored)
  else
    match s.store.dedup cid with
    | some o => (s, Reply.replay o)
    | none => decideFresh g s now cid identity false payload

def mintCommandG (g : Game S C E) (checked : Bool) (s : Server S E) (now : Nat)
    (available : Bool) : Server S E :=
  match g.availability s.state available now with
  | none => s
  | some [] => s
  | some (e :: es) =>
    if checked = true ∧ (s.store.dedup (mintId s.store.log.length)).isSome = true then s
    else commit g s now (mintId s.store.log.length) serviceActor false (e :: es)

def mintCommand (g : Game S C E) (s : Server S E) (now : Nat) (available : Bool) :
    Server S E :=
  mintCommandG g true s now available

def registerGate (s : Server S E) (c : Conn) : Bool :=
  reservedActor c.actor || s.conns.any fun d => d.id == c.id

def register (s : Server S E) (c : Conn) : Server S E :=
  if registerGate s c = true then s
  else { s with conns := c :: s.conns }

def unregister (s : Server S E) (id : Nat) : Server S E :=
  { s with conns := s.conns.filter fun c => c.id != id }

def restart (g : Game S C E) (s : Server S E) : Server S E :=
  { s with state := (events s.store.log).foldl g.reduce g.initial }

inductive Action (C : Type) where
  | client (now conn claimed cid submittedTs : Nat) (payload : C)
  | inject (now identity cid : Nat) (payload : C)
  | mint (now : Nat) (available : Bool)
  | register (conn : Conn)
  | unregister (id : Nat)
  | restart

def apply (g : Game S C E) (s : Server S E) : Action C → Server S E
  | .client now conn claimed cid ts payload =>
    (clientCommand g s now conn claimed cid ts payload).1
  | .inject now identity cid payload => (injectCommand g s now identity cid payload).1
  | .mint now available => mintCommand g s now available
  | .register c => register s c
  | .unregister id => unregister s id
  | .restart => restart g s

def run (g : Game S C E) : Server S E → List (Action C) → Server S E
  | s, [] => s
  | s, a :: as => run g (apply g s a) as

end roomproofs
