namespace roomproofs

inductive View where
  | full
  | authority
  | dependent
  | dependentRead
  | presence
  deriving DecidableEq

structure Conn where
  id : Nat
  actor : Nat
  view : View

structure Entry (E : Type) where
  seq : Nat
  event : E
  actor : Nat
  ts : Nat
  fromConn : Bool

inductive Outcome (E : Type) where
  | committed (entries : List (Entry E))
  | rejected (code : Nat)

structure Store (E : Type) where
  log : List (Entry E)
  dedup : Nat → Option (Outcome E)

structure Server (S E : Type) where
  store : Store E
  state : S
  conns : List Conn

structure Game (S C E : Type) where
  initial : S
  handle : S → C → Nat → Option (List E)
  reduce : S → E → S
  audience : E → Option (List Nat)
  authorized : Nat → C → Bool
  availability : S → Bool → Nat → Option (List E)

inductive Reply (E : Type) where
  | committed (entries : List (Entry E))
  | replay (outcome : Outcome E)
  | rejected (code : Nat)
  | refused
  | ignored

def schedulerActor : Nat := 0
def presenceActor : Nat := 1
def serviceActor : Nat := 2

def reservedActor (a : Nat) : Bool := decide (a < 3)

def isClientId (n : Nat) : Bool := decide (n % 3 = 0)
def isMintId (n : Nat) : Bool := decide (n % 3 = 1)
def isTrustedId (n : Nat) : Bool := decide (n % 3 = 2)

def mintId (tip : Nat) : Nat := 3 * (tip + 1) + 1

def events {E : Type} (log : List (Entry E)) : List E := log.map (·.event)

def Server.init {S C E : Type} (g : Game S C E) : Server S E :=
  { store := { log := [], dedup := fun _ => none }, state := g.initial, conns := [] }

def contigB {E : Type} : Nat → List (Entry E) → Bool
  | _, [] => true
  | a, e :: es => decide (e.seq = a + 1) && contigB (a + 1) es

def Contig {E : Type} (a : Nat) (l : List (Entry E)) : Prop := contigB a l = true

end roomproofs
