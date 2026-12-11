import dbschema.contract

namespace DbSchema

structure DCol where
  ty : Ty
  fill : Option Expr

structure DTable where
  name : Name
  cols : Name → Option DCol
  retired : Name → Option Ty
  uniques : List (List Name)
  indexes : List (List Name)

abbrev Declared := List DTable

def managedTy (n : Name) : Option Ty :=
  if n = idName then some Ty.text
  else if n = createdAtName ∨ n = updatedAtName ∨ n = deletedAtName then some Ty.timestamp
  else none

def DTable.desiredTy (d : DTable) (n : Name) : Option Ty :=
  match managedTy n with
  | some ty => some ty
  | none => (d.cols n).map (·.ty)

def collect {α β : Type} : List α → (α → Option (List β)) → Option (List β)
  | [], _ => some []
  | a :: as, f =>
      match f a with
      | none => none
      | some xs =>
          match collect as f with
          | none => none
          | some ys => some (xs ++ ys)

def widenIf (t n : Name) (col : Col) : List Op :=
  if col.ty = Ty.integer ∧ col.narrow = true then [Op.widenInteger t n] else []

def colRepair (d : DTable) (tb : Table) (n : Name) : Option (List Op) :=
  match tb.cols n with
  | none => if n = idName then none else some []
  | some col =>
      match d.desiredTy n with
      | some ty =>
          if col.ty ≠ ty then none
          else if n = idName ∧ col.nullable = true then none
          else some (widenIf d.name n col
            ++ (if n ≠ idName ∧ col.nullable = false then [Op.dropNotNull d.name n] else []))
      | none =>
          match d.retired n with
          | some ty =>
              if col.ty ≠ ty then none
              else some (widenIf d.name n col
                ++ (if n ≠ idName ∧ col.nullable = false then [Op.dropNotNull d.name n] else []))
          | none => none

def isDefaultName (n : Name) : Bool := n == idName || n == createdAtName || n == updatedAtName

def colDefaultDrop (d : DTable) (tb : Table) (n : Name) : List Op :=
  match tb.cols n with
  | some col => if isDefaultName n ∧ col.hasDefault = true then [Op.dropDefault d.name n] else []
  | none => []

def retiredAdd (d : DTable) (tb : Table) (n : Name) : List Op :=
  match d.retired n, tb.cols n with
  | some ty, none => [Op.addColumn d.name n ty]
  | _, _ => []

def declAdd (d : DTable) (tb : Table) (n : Name) : List Op :=
  match d.desiredTy n, tb.cols n with
  | some ty, none => [Op.addColumn d.name n ty]
  | _, _ => []

def declBackfill (d : DTable) (tb : Table) (n : Name) : List Op :=
  match (d.cols n).bind (·.fill), tb.cols n with
  | some e, none => [Op.backfill d.name n e]
  | _, _ => []

def createCols (d : DTable) (N : Nat) : List (Name × Ty) :=
  (List.range N).filterMap (fun n =>
    match d.desiredTy n with
    | some ty => some (n, ty)
    | none => (d.retired n).map (fun ty => (n, ty)))

def uniqueDrift (d : DTable) (tb : Table) : Bool :=
  d.uniques.any (fun u => !(tb.uniques.contains u))

def planTable (N : Nat) (d : DTable) (db : Db) : Option (List Op) :=
  match db.tables d.name with
  | none => some [Op.createTable d.name (createCols d N) d.uniques]
  | some tb =>
      if uniqueDrift d tb then none
      else
        match collect (List.range N) (colRepair d tb) with
        | none => none
        | some repairs =>
            some (repairs
              ++ (List.range N).flatMap (colDefaultDrop d tb)
              ++ (List.range N).flatMap (retiredAdd d tb)
              ++ (List.range N).flatMap (declAdd d tb)
              ++ (List.range N).flatMap (declBackfill d tb))

def planTables (N : Nat) : Declared → Db → Option (List Op) :=
  fun decl db => collect decl (planTable N · db)

def indexPresent (db : Db) (t : Name) (cols : List Name) : Bool :=
  db.indexes.any (fun ix => ix.table == t && ix.cols == cols && ix.valid)

def planIndexes (decl : Declared) (db : Db) : List Op :=
  (db.indexes.filter (fun ix => ix.valid == false && decl.any (fun d => d.name == ix.table))).map
      (fun ix => Op.dropInvalidIndex ix.table ix.cols)
  ++ decl.flatMap (fun d =>
      d.indexes.filterMap (fun cols =>
        if indexPresent db d.name cols then none else some (Op.createIndex d.name cols)))

def indexColsMissing (decl : Declared) (db : Db) : Bool :=
  decl.any (fun d =>
    match db.tables d.name with
    | none => false
    | some tb => d.indexes.any (fun cols => !(allCols tb cols)))

def planIndexOnly (N : Nat) (decl : Declared) (db : Db) : Option (List Op) :=
  if decl.any (fun d => (db.tables d.name).isNone) || indexColsMissing decl db then none
  else
    match planTables N decl db with
    | none => none
    | some _ => some (planIndexes decl db)

def planAll (N : Nat) (decl : Declared) (db : Db) : Option (List Op) :=
  match planTables N decl db with
  | none => none
  | some ops => some (ops ++ planIndexes decl db)

end DbSchema
