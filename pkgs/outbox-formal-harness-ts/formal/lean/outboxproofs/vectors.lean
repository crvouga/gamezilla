import outboxproofs

open outboxproofs

def jsonNats (xs : List Nat) : String := "[" ++ ",".intercalate (xs.map toString) ++ "]"

def jsonPair (p : Nat × Nat) : String := "[" ++ toString p.1 ++ "," ++ toString p.2 ++ "]"

def jsonPairs (xs : List (Nat × Nat)) : String := "[" ++ ",".intercalate (xs.map jsonPair) ++ "]"

def jsonOpt : Option Nat → String
  | none => "null"
  | some n => toString n

def jsonRow (r : Row) : String :=
  "{\"event\":" ++ toString r.event ++ ",\"type\":" ++ toString r.type ++ ",\"existing\":" ++ jsonOpt r.existing ++ "}"

def registry : Nat → List Nat
  | 0 => [10, 11]
  | 1 => [12]
  | _ => []

def rowUniverse : List Row :=
  [1, 2].flatMap fun e => [0, 1].flatMap fun t => [none, some 10, some 11, some 12].map fun x => ⟨e, t, x⟩

def rowLists : Nat → List (List Row)
  | 0 => [[]]
  | n + 1 => [[]] ++ rowUniverse.flatMap fun r => (rowLists n).map (r :: ·)

def missingRow (rows : List Row) (limit : Nat) : String :=
  "{\"rows\":[" ++ ",".intercalate (rows.map jsonRow) ++ "],\"limit\":" ++ toString limit
    ++ ",\"missing\":" ++ jsonPairs (missing rows registry limit) ++ "}"

def missingRows : List String :=
  (rowLists 3).flatMap fun rows => [1, 2, 3].map fun limit => missingRow rows limit

def slotRows : List String :=
  (List.range 41).flatMap fun now => (List.range 7).map fun i =>
    "[" ++ toString now ++ "," ++ toString (i + 1) ++ "," ++ toString (slotOf now (i + 1)) ++ "]"

def partialMaps : List Table :=
  [none, some 0, some 1].flatMap fun a => [none, some 0, some 1].flatMap fun b =>
    [none, some 0, some 1].map fun c =>
      [(1, a), (2, b), (3, c)].filterMap fun (k, v) => v.map (k, ·)

def orders (t : Table) : List Table := [t, t.reverse]

def syncRow (w c : Table) : String :=
  "{\"wanted\":" ++ jsonPairs w ++ ",\"current\":" ++ jsonPairs c ++ ",\"retired\":" ++ jsonNats (retired w c)
    ++ ",\"changed\":" ++ jsonPairs (changed w c) ++ "}"

def syncRows : List String :=
  partialMaps.flatMap fun w => partialMaps.flatMap fun c =>
    (orders w).flatMap fun w' => (orders c).map fun c' => syncRow w' c'

def main : IO Unit := do
  IO.println ("{\"registry\":{\"0\":[10,11],\"1\":[12]},\"missing\":[" ++ ",".intercalate missingRows
    ++ "],\"slots\":[" ++ ",".intercalate slotRows ++ "],\"sync\":[" ++ ",".intercalate syncRows ++ "]}")
