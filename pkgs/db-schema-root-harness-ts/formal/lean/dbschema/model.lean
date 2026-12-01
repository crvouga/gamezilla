namespace DbSchema

abbrev Name := Nat

abbrev Val := Nat

abbrev Row := Name → Option Val

inductive Ty where
  | uuid | text | integer | boolean | timestamp | json | real | blob | numeric | date
  deriving DecidableEq, Repr

structure Col where
  ty : Ty
  nullable : Bool
  narrow : Bool
  hasDefault : Bool

structure Index where
  table : Name
  cols : List Name
  valid : Bool

structure Table where
  cols : Name → Option Col
  rows : List Row
  uniques : List (List Name)

structure Db where
  tables : Name → Option Table
  indexes : List Index

def idName : Name := 0
def createdAtName : Name := 1
def updatedAtName : Name := 2
def deletedAtName : Name := 3

def upd {β : Type} (f : Name → β) (n : Name) (v : β) : Name → β :=
  fun m => if m = n then v else f m

inductive Fn1 where
  | trim | lower | upper
  deriving DecidableEq, Repr

inductive Fn2 where
  | coalesce | concat
  deriving DecidableEq, Repr

inductive Expr where
  | const (v : Val)
  | col (c : Name)
  | app1 (f : Fn1) (e : Expr)
  | app2 (f : Fn2) (a b : Expr)

def Fn1.interp : Fn1 → Option Val → Option Val
  | _, v => v

def Fn2.interp : Fn2 → Option Val → Option Val → Option Val
  | .coalesce, a, b => a.orElse (fun _ => b)
  | .concat, a, b => a.bind (fun x => b.map (fun y => x + y))

def Expr.eval : Expr → Row → Option Val
  | .const v, _ => some v
  | .col c, r => r c
  | .app1 f e, r => f.interp (e.eval r)
  | .app2 f a b, r => f.interp (a.eval r) (b.eval r)

def Expr.refs : Expr → List Name
  | .const _ => []
  | .col c => [c]
  | .app1 _ e => e.refs
  | .app2 _ a b => a.refs ++ b.refs

inductive Op where
  | createTable (t : Name) (cols : List (Name × Ty)) (uniques : List (List Name))
  | addColumn (t c : Name) (ty : Ty)
  | backfill (t c : Name) (e : Expr)
  | createIndex (t : Name) (cols : List Name)
  | dropInvalidIndex (t : Name) (cols : List Name)
  | dropNotNull (t c : Name)
  | widenInteger (t c : Name)
  | dropDefault (t c : Name)

structure St where
  db : Db
  created : List Name
  added : List (Name × Name)

def Db.setTable (db : Db) (t : Name) (tb : Table) : Db :=
  { db with tables := fun u => if u = t then some tb else db.tables u }

def newCol (ty : Ty) (n : Name) : Col :=
  { ty := ty, nullable := n != idName, narrow := false, hasDefault := false }

def addedCol (ty : Ty) : Col :=
  { ty := ty, nullable := true, narrow := false, hasDefault := false }

def colsOfList (cols : List (Name × Ty)) : Name → Option Col :=
  fun n => (cols.find? (fun p => p.1 == n)).map (fun p => newCol p.2 n)

def hasCol (tb : Table) (c : Name) : Bool := (tb.cols c).isSome

def allCols (tb : Table) (ns : List Name) : Bool := ns.all (hasCol tb)

def uniqueNames (cols : List (Name × Ty)) : Bool :=
  (cols.map Prod.fst).eraseDups.length == cols.length

def uniquesOk (cols : List (Name × Ty)) (uniques : List (List Name)) : Bool :=
  uniques.all (fun u => u.all (fun n => (cols.map Prod.fst).contains n))

def updateCol (tb : Table) (c : Name) (f : Col → Col) : Table :=
  { tb with cols := fun n => if n = c then (tb.cols n).map f else tb.cols n }

def modCol (db : Db) (t : Name) (tb : Table) (c : Name) (f : Col → Col) : Db :=
  db.setTable t (updateCol tb c f)

def step : Op → St → Option St
  | .createTable t cols uniques, st =>
      if st.db.tables t = none ∧ (cols.map Prod.fst).contains idName = true
          ∧ uniqueNames cols = true ∧ uniquesOk cols uniques = true then
        some { st with
          db := st.db.setTable t { cols := colsOfList cols, rows := [], uniques := uniques },
          created := t :: st.created }
      else none
  | .addColumn t c ty, st =>
      match st.db.tables t with
      | none => none
      | some tb =>
          if st.created.contains t = false ∧ hasCol tb c = false then
            some { st with
              db := st.db.setTable t { tb with cols := upd tb.cols c (some (addedCol ty)) },
              added := (t, c) :: st.added }
          else none
  | .backfill t c e, st =>
      match st.db.tables t with
      | none => none
      | some tb =>
          if st.added.contains (t, c) = true ∧ hasCol tb c = true
              ∧ allCols tb e.refs = true ∧ e.refs.contains c = false then
            some { st with
              db := st.db.setTable t { tb with
                rows := tb.rows.map (fun r =>
                  match r c with
                  | none => upd r c (e.eval r)
                  | some _ => r) } }
          else none
  | .createIndex t cols, st =>
      match st.db.tables t with
      | none => none
      | some tb =>
          if allCols tb cols = true
              ∧ st.db.indexes.any (fun ix => ix.table == t && ix.cols == cols) = false then
            some { st with db := { st.db with indexes := ⟨t, cols, true⟩ :: st.db.indexes } }
          else none
  | .dropInvalidIndex t cols, st =>
      if st.db.indexes.any (fun ix => ix.table == t && ix.cols == cols && ix.valid == false) = true then
        some { st with db := { st.db with
          indexes := st.db.indexes.filter (fun ix => !(ix.table == t && ix.cols == cols)) } }
      else none
  | .dropNotNull t c, st =>
      match st.db.tables t with
      | none => none
      | some tb =>
          match tb.cols c with
          | none => none
          | some col =>
              if c != idName ∧ col.nullable = false then
                some { st with db := modCol st.db t tb c (fun x => { x with nullable := true }) }
              else none
  | .widenInteger t c, st =>
      match st.db.tables t with
      | none => none
      | some tb =>
          match tb.cols c with
          | none => none
          | some col =>
              if col.ty = Ty.integer ∧ col.narrow = true then
                some { st with db := modCol st.db t tb c (fun x => { x with narrow := false }) }
              else none
  | .dropDefault t c, st =>
      match st.db.tables t with
      | none => none
      | some tb =>
          match tb.cols c with
          | none => none
          | some col =>
              if (c == idName || c == createdAtName || c == updatedAtName) ∧ col.hasDefault = true then
                some { st with db := modCol st.db t tb c (fun x => { x with hasDefault := false }) }
              else none

def run : List Op → St → Option St
  | [], st => some st
  | op :: ops, st =>
      match step op st with
      | none => none
      | some st' => run ops st'

def St.initial (db : Db) : St := { db := db, created := [], added := [] }

end DbSchema
