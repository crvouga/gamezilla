import indexproofs.model

open indexproofs

def lists (cols : List Nat) : Nat → List (List Nat)
  | 0 => [[]]
  | n + 1 => [[]] ++ cols.flatMap (fun c => (lists cols n).map (c :: ·))

def jsonNats (xs : List Nat) : String := "[" ++ ",".intercalate (xs.map toString) ++ "]"

def jsonPred : Option Nat → String
  | none => "null"
  | some p => toString p

def jsonShape (s : Shape) : String :=
  "{\"eqs\":" ++ jsonNats s.eqs ++ ",\"rest\":" ++ jsonNats s.rest ++ ",\"pred\":" ++ jsonPred s.pred ++ "}"

def jsonCandidate : Option Shape → String
  | none => "null"
  | some s => jsonShape s

def small : List (List Nat) := lists [0, 1, 2] 2

def paths : List Path :=
  small.flatMap fun e => (lists [0, 1, 2] 3).flatMap fun r => small.map fun o => ⟨0, e, r, o, none⟩

def preds : List (Option Nat) := [none, some 1, some 2]

def shapes : List Shape :=
  ((paths.filterMap candidate).eraseDups).flatMap fun s => preds.map fun p => { s with pred := p }

def indexCols : List (List Nat) := (lists [0, 1, 2, 3] 3).filter (· ≠ [])

def pathRow (p : Path) : String :=
  "{\"eq\":" ++ jsonNats p.eq ++ ",\"range\":" ++ jsonNats p.range ++ ",\"order\":" ++ jsonNats p.order
    ++ ",\"candidate\":" ++ jsonCandidate (candidate p) ++ "}"

def servesRow (cols : List Nat) (ip : Option Nat) (s : Shape) : String :=
  "{\"cols\":" ++ jsonNats cols ++ ",\"pred\":" ++ jsonPred ip ++ ",\"shape\":" ++ jsonShape s
    ++ ",\"serves\":" ++ toString (serves ⟨0, cols, ip⟩ s) ++ "}"

def servesRows : List String :=
  shapes.flatMap fun s => indexCols.flatMap fun c => [none, some 1].map fun ip => servesRow c ip s

def main : IO Unit := do
  IO.println ("{\"paths\":[" ++ ",".intercalate (paths.map pathRow) ++ "],\"serves\":["
    ++ ",".intercalate servesRows ++ "]}")
