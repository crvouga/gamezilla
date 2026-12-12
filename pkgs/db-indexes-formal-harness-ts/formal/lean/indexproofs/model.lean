namespace indexproofs

abbrev Col := Nat
abbrev Table := Nat

def pk : Col := 0

structure Path where
  table : Table
  eq : List Col
  range : List Col
  order : List Col
  pred : Option Nat
deriving DecidableEq, Repr

structure Shape where
  table : Table
  eqs : List Col
  rest : List Col
  pred : Option Nat
deriving DecidableEq, Repr

structure Index where
  table : Table
  cols : List Col
  pred : Option Nat
deriving DecidableEq, Repr

def Shape.key (s : Shape) : List Col := s.eqs ++ s.rest

def Shape.index (s : Shape) : Index := ⟨s.table, s.key, s.pred⟩

def predServes : Option Nat → Option Nat → Bool
  | none, _ => true
  | some p, q => q == some p

def keyServes (cols : List Col) (s : Shape) : Bool :=
  let n := s.key.length
  let pre := cols.take n
  (n != 0) && decide (n ≤ cols.length) &&
    (pre.take s.eqs.length).all (fun c => s.eqs.contains c) &&
    (pre.drop s.eqs.length == s.rest)

def serves (ix : Index) (s : Shape) : Bool :=
  (ix.table == s.table) && predServes ix.pred s.pred && keyServes ix.cols s

def PrefixCovers (a b : Index) : Prop :=
  a.table = b.table ∧ predServes a.pred b.pred = true ∧ b.cols <+: a.cols

def dedup : List Col → List Col
  | [] => []
  | x :: xs => x :: (dedup xs).filter (fun y => y != x)

def pkServed (p : Path) : Bool :=
  p.eq.contains pk || (p.eq.isEmpty && (p.range ++ p.order).head? == some pk)

def Path.sorted (p : Path) : List Col := p.range ++ p.order.filter (fun c => c != pk)

def Path.shape (p : Path) : Shape :=
  ⟨p.table, dedup p.eq, (dedup p.sorted).filter (fun c => !p.eq.contains c), p.pred⟩

def candidate (p : Path) : Option Shape :=
  if p.shape.key.isEmpty || pkServed p then none else some p.shape

def greedy : List Shape → List Shape → List Shape
  | kept, [] => kept
  | kept, c :: cs =>
    if kept.any (fun k => serves k.index c) then greedy kept cs else greedy (kept ++ [c]) cs

def replaceable (srcs : List Shape) (v : Shape) (others : List Shape) : Bool :=
  srcs.all (fun s => !serves v.index s || others.any (fun o => serves o.index s))

def prune (srcs : List Shape) : List Shape → List Shape → List Shape
  | [], cur => cur
  | v :: vs, cur =>
    if cur.contains v && replaceable srcs v (cur.erase v) then prune srcs vs (cur.erase v)
    else prune srcs vs cur

def fresh (paths : List Path) (declared : List Index) : List Shape :=
  (paths.filterMap candidate).filter (fun c => !declared.any (fun d => serves d c))

def plan (order visit : List Shape → List Shape) (paths : List Path) (declared : List Index) :
    List Shape :=
  let srcs := fresh paths declared
  let g := greedy [] (order srcs)
  prune srcs (visit g) g

def Necessary (srcs : List Shape) (r : List Shape) (k : Shape) : Prop :=
  ∃ s ∈ srcs, serves k.index s = true ∧ ∀ o ∈ r.erase k, serves o.index s = false

end indexproofs
