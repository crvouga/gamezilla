import DbSchema

namespace DbSchema

def nameBound : Nat := 8
def tableName : Name := 100

structure ColSpec where
  name : Name
  ty : Ty
  nullable : Bool
  narrow : Bool
  hasDefault : Bool

structure DeclCol where
  name : Name
  ty : Ty
  fill : Option Expr

structure Case where
  declCols : List DeclCol
  retired : List (Name × Ty)
  uniques : List (List Name)
  indexes : List (List Name)
  tableCols : Option (List ColSpec)
  tableUniques : List (List Name)
  dbIndexes : List (List Name × Bool)

def lookupCol (cs : List ColSpec) (n : Name) : Option Col :=
  (cs.find? (fun c => c.name == n)).map
    (fun c => { ty := c.ty, nullable := c.nullable, narrow := c.narrow, hasDefault := c.hasDefault })

def Case.dtable (c : Case) : DTable :=
  { name := tableName
    cols := fun n => (c.declCols.find? (fun d => d.name == n)).map (fun d => { ty := d.ty, fill := d.fill })
    retired := fun n => (c.retired.find? (fun p => p.1 == n)).map Prod.snd
    uniques := c.uniques
    indexes := c.indexes }

def Case.db (c : Case) : Db :=
  { tables := fun t =>
      if t = tableName then
        c.tableCols.map (fun cs => { cols := lookupCol cs, rows := [], uniques := c.tableUniques })
      else none
    indexes := c.dbIndexes.map (fun p => { table := tableName, cols := p.1, valid := p.2 }) }

def tyName : Ty → String
  | .uuid => "uuid" | .text => "text" | .integer => "integer" | .boolean => "boolean"
  | .timestamp => "timestamp" | .json => "json" | .real => "real" | .blob => "blob"
  | .numeric => "numeric" | .date => "date"

def jList (xs : List String) : String := "[" ++ String.intercalate "," xs ++ "]"
def jNat (n : Nat) : String := toString n
def jStr (s : String) : String := "\"" ++ s ++ "\""
def jBool (b : Bool) : String := if b then "true" else "false"
def jNames (ns : List Name) : String := jList (ns.map jNat)

def fn1Name : Fn1 → String
  | .trim => "trim" | .lower => "lower" | .upper => "upper"

def fn2Name : Fn2 → String
  | .coalesce => "coalesce" | .concat => "concat"

def jExpr : Expr → String
  | .const v => "{\"k\":\"const\",\"v\":" ++ jNat v ++ "}"
  | .col c => "{\"k\":\"col\",\"c\":" ++ jNat c ++ "}"
  | .app1 f e => "{\"k\":\"app1\",\"f\":" ++ jStr (fn1Name f) ++ ",\"e\":" ++ jExpr e ++ "}"
  | .app2 f a b =>
      "{\"k\":\"app2\",\"f\":" ++ jStr (fn2Name f) ++ ",\"a\":" ++ jExpr a ++ ",\"b\":" ++ jExpr b ++ "}"

def jOp : Op → String
  | .createTable t cols uniques =>
      "{\"op\":\"create_table\",\"t\":" ++ jNat t ++ ",\"cols\":"
        ++ jList (cols.map (fun p => "[" ++ jNat p.1 ++ "," ++ jStr (tyName p.2) ++ "]"))
        ++ ",\"uniques\":" ++ jList (uniques.map jNames) ++ "}"
  | .addColumn t c ty =>
      "{\"op\":\"add_column\",\"t\":" ++ jNat t ++ ",\"c\":" ++ jNat c ++ ",\"ty\":" ++ jStr (tyName ty) ++ "}"
  | .backfill t c e =>
      "{\"op\":\"backfill\",\"t\":" ++ jNat t ++ ",\"c\":" ++ jNat c ++ ",\"e\":" ++ jExpr e ++ "}"
  | .createIndex t cols =>
      "{\"op\":\"create_index\",\"t\":" ++ jNat t ++ ",\"cols\":" ++ jNames cols ++ "}"
  | .dropInvalidIndex t cols =>
      "{\"op\":\"drop_invalid_index\",\"t\":" ++ jNat t ++ ",\"cols\":" ++ jNames cols ++ "}"
  | .dropNotNull t c => "{\"op\":\"drop_not_null\",\"t\":" ++ jNat t ++ ",\"c\":" ++ jNat c ++ "}"
  | .widenInteger t c => "{\"op\":\"widen_integer\",\"t\":" ++ jNat t ++ ",\"c\":" ++ jNat c ++ "}"
  | .dropDefault t c => "{\"op\":\"drop_default\",\"t\":" ++ jNat t ++ ",\"c\":" ++ jNat c ++ "}"

def jDeclCol (d : DeclCol) : String :=
  "{\"name\":" ++ jNat d.name ++ ",\"ty\":" ++ jStr (tyName d.ty) ++ ",\"fill\":"
    ++ (match d.fill with | none => "null" | some e => jExpr e) ++ "}"

def jColSpec (c : ColSpec) : String :=
  "{\"name\":" ++ jNat c.name ++ ",\"ty\":" ++ jStr (tyName c.ty) ++ ",\"nullable\":" ++ jBool c.nullable
    ++ ",\"narrow\":" ++ jBool c.narrow ++ ",\"hasDefault\":" ++ jBool c.hasDefault ++ "}"

def jCase (c : Case) : String :=
  "{\"declCols\":" ++ jList (c.declCols.map jDeclCol)
    ++ ",\"retired\":" ++ jList (c.retired.map (fun p => "[" ++ jNat p.1 ++ "," ++ jStr (tyName p.2) ++ "]"))
    ++ ",\"uniques\":" ++ jList (c.uniques.map jNames)
    ++ ",\"indexes\":" ++ jList (c.indexes.map jNames)
    ++ ",\"table\":" ++ (match c.tableCols with
        | none => "null"
        | some cs => "{\"cols\":" ++ jList (cs.map jColSpec) ++ ",\"uniques\":" ++ jList (c.tableUniques.map jNames) ++ "}")
    ++ ",\"dbIndexes\":" ++ jList (c.dbIndexes.map (fun p => "{\"cols\":" ++ jNames p.1 ++ ",\"valid\":" ++ jBool p.2 ++ "}"))
    ++ "}"

def postCols (db : Db) : List String :=
  (List.range nameBound).map (fun n =>
    match db.tables tableName with
    | none => "-"
    | some tb =>
        match tb.cols n with
        | none => "-"
        | some c => tyName c.ty ++ ":" ++ (if c.nullable then "n" else "r") ++ (if c.narrow then "w" else "-")
            ++ (if c.hasDefault then "d" else "-"))

def postUniques (db : Db) : List (List Name) :=
  match db.tables tableName with
  | none => []
  | some tb => tb.uniques

def postIndexes (db : Db) : List String :=
  db.indexes.map (fun ix => (if ix.valid then "v" else "i") ++ ":" ++ String.intercalate "," (ix.cols.map toString))

def hasNarrow (tb : Table) : Bool :=
  (List.range nameBound).any (fun n => match tb.cols n with | some c => c.narrow | none => false)

def satisfiesB (decl : Declared) (db : Db) : Bool :=
  decl.all (fun d =>
    match db.tables d.name with
    | none => false
    | some tb =>
        (List.range nameBound).all (fun n =>
          match tb.cols n with
          | none => (d.desiredTy n).isNone && (d.retired n).isNone
          | some col =>
              (match d.desiredTy n with
                | some ty => col.ty == ty && !col.narrow
                    && (if n == idName then !col.nullable else col.nullable)
                | none => match d.retired n with
                    | some ty => col.ty == ty && !col.narrow && col.nullable
                    | none => false)
              && (!isDefaultName n || !col.hasDefault))
        && d.uniques.all (fun u => tb.uniques.contains u))
  && decl.all (fun d => d.indexes.all (fun cols => indexPresent db d.name cols))
  && db.indexes.all (fun ix => !(decl.any (fun d => d.name == ix.table)) || ix.valid)

def jResult (decl : Declared) (db : Db) (r : Option (List Op)) (full : Bool) : String :=
  match r with
  | none => "{\"drift\":true}"
  | some ops =>
      let base := "{\"ops\":" ++ jList (ops.map jOp)
      if full then
        match run ops (St.initial db) with
        | none => base ++ ",\"run\":false}"
        | some st' =>
            base ++ ",\"run\":true,\"satisfied\":" ++ jBool (satisfiesB decl st'.db)
              ++ ",\"post\":" ++ jList ((postCols st'.db).map jStr)
              ++ ",\"postUniques\":" ++ jList ((postUniques st'.db).map jNames)
              ++ ",\"postIndexes\":" ++ jList ((postIndexes st'.db).map jStr) ++ "}"
      else base ++ "}"

def jVector (c : Case) : String :=
  let decl : Declared := [c.dtable]
  let db := c.db
  "{\"input\":" ++ jCase c
    ++ ",\"all\":" ++ jResult decl db (planAll nameBound decl db) true
    ++ ",\"table\":" ++ jResult decl db (planTables nameBound decl db) false
    ++ ",\"index\":" ++ jResult decl db (planIndexOnly nameBound decl db) false ++ "}"

structure Rng where
  state : Nat

def Rng.next (r : Rng) : Rng × Nat :=
  let s := (r.state * 1103515245 + 12345) % 2147483648
  ({ state := s }, s / 65536)

def Rng.below (r : Rng) (n : Nat) : Rng × Nat :=
  let (r', v) := r.next
  (r', v % n)

def pickTy (r : Rng) : Rng × Ty :=
  let (r, v) := r.below 3
  (r, if v == 0 then Ty.text else if v == 1 then Ty.integer else Ty.json)

def genExpr (r : Rng) (cands : List Name) : Rng × Option Expr :=
  let (r, v) := r.below 6
  match cands with
  | [] => (r, if v == 0 then some (Expr.const 0) else none)
  | c :: rest =>
      let (r, k) := r.below (rest.length + 1)
      let pickN := (c :: rest).getD k c
      if v == 0 then (r, some (Expr.const 1))
      else if v == 1 then (r, some (Expr.col pickN))
      else if v == 2 then (r, some (Expr.app1 Fn1.lower (Expr.col pickN)))
      else if v == 3 then (r, some (Expr.app2 Fn2.coalesce (Expr.col pickN) (Expr.const 0)))
      else (r, none)

def genCase (seed : Nat) : Case × Nat :=
  let r : Rng := { state := seed }
  let names := [4, 5, 6, 7]
  let step := fun (acc : Rng × List (Name × Nat)) (n : Name) =>
    let (r, v) := acc.1.below 4
    (r, acc.2 ++ [(n, v)])
  let (r, roles) := names.foldl step (r, [])
  let declNames := (roles.filter (fun p => p.2 == 0 || p.2 == 1)).map Prod.fst
  let retNames := (roles.filter (fun p => p.2 == 2)).map Prod.fst
  let step2 := fun (acc : Rng × List DeclCol) (n : Name) =>
    let (r, ty) := pickTy acc.1
    let (r, fill) := genExpr r ((names.filter (fun m => m != n && (declNames.contains m || retNames.contains m))))
    (r, acc.2 ++ [{ name := n, ty := ty, fill := fill }])
  let (r, declCols) := declNames.foldl step2 (r, [])
  let step3 := fun (acc : Rng × List (Name × Ty)) (n : Name) =>
    let (r, ty) := pickTy acc.1
    (r, acc.2 ++ [(n, ty)])
  let (r, retired) := retNames.foldl step3 (r, [])
  let (r, u1) := r.below 3
  let uniques : List (List Name) :=
    match declNames with
    | a :: b :: _ => if u1 == 0 then [[a]] else if u1 == 1 then [[a, b]] else []
    | _ => []
  let (r, i1) := r.below 3
  let indexCandidates : List (List Name) :=
    match declNames with
    | a :: b :: _ => if i1 == 0 then [[a]] else if i1 == 1 then [[b, a]] else []
    | a :: _ => if i1 == 0 then [[a]] else []
    | _ => []
  let indexes := indexCandidates.filter (fun ix => !(uniques.contains ix))
  let (r, present) := r.below 6
  let expectedTy := fun (n : Name) =>
    if n == 0 then some Ty.text
    else if n < 4 then some Ty.timestamp
    else match declCols.find? (fun d => d.name == n) with
      | some d => some d.ty
      | none => (retired.find? (fun p => p.1 == n)).map Prod.snd
  let step4 := fun (acc : Rng × List ColSpec) (n : Name) =>
    let (r, k) := acc.1.below 100
    let (r, wrong) := r.below 100
    let (r, rty) := pickTy r
    let (r, nul) := r.below 100
    let (r, nar) := r.below 100
    let (r, dflt) := r.below 100
    let ety := expectedTy n
    let keep := match ety with
      | some _ => n < 4 || k < 80
      | none => k < 6
    let ty := match ety with
      | some t => if n < 4 || wrong >= 4 then t else rty
      | none => rty
    let col : ColSpec :=
      if n == 0 then { name := 0, ty := Ty.text, nullable := false, narrow := false, hasDefault := dflt < 25 }
      else { name := n, ty := ty, nullable := nul < 85, narrow := ty == Ty.integer && n >= 4 && nar < 25,
             hasDefault := n < 3 && dflt < 25 }
    (r, if keep then acc.2 ++ [col] else acc.2)
  let (r, cols) := (List.range 8).foldl step4 (r, [])
  let ensureId := if cols.any (fun c => c.name == 0) then cols
    else { name := 0, ty := Ty.text, nullable := false, narrow := false, hasDefault := false } :: cols
  let (r, uq) := r.below 3
  let tableUniques : List (List Name) :=
    if uq == 0 then uniques else if uq == 1 then [] else uniques.take 0
  let (r, ix) := r.below 4
  let dbIndexes : List (List Name × Bool) :=
    match indexes with
    | c :: _ => if ix == 0 then [(c, true)] else if ix == 1 then [(c, false)] else if ix == 2 then [([4], true)] else []
    | [] => if ix == 3 then [([5], false)] else []
  let tableCols := if present == 0 then none else some ensureId
  ({ declCols := declCols, retired := retired, uniques := uniques, indexes := indexes,
     tableCols := tableCols, tableUniques := tableUniques, dbIndexes := dbIndexes }, r.state)

def vectorCount : Nat := 160

partial def genAll (n : Nat) (seed : Nat) (acc : List Case) : List Case :=
  if n == 0 then acc.reverse
  else
    let (c, s) := genCase seed
    genAll (n - 1) (s + 7919) (c :: acc)

def allVectors : List Case := genAll vectorCount 20260101 []

end DbSchema

def main : IO Unit := do
  let vs := DbSchema.allVectors.map DbSchema.jVector
  IO.println ("{\"universe\":" ++ toString DbSchema.nameBound ++ ",\"table\":" ++ toString DbSchema.tableName
    ++ ",\"vectors\":[\n" ++ String.intercalate ",\n" vs ++ "\n]}")
