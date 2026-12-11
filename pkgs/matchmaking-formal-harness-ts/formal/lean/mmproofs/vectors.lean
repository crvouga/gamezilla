import mmproofs.model

open mmproofs

def pairBit (n a b : Nat) : Nat :=
  let lo := min a b
  let hi := max a b
  lo * n + hi

def accepts (n mask : Nat) (a b : Nat) : Bool :=
  a != b && (mask >>> pairBit n a b) % 2 == 1

def jsonNats (xs : List Nat) : String := "[" ++ ",".intercalate (xs.map toString) ++ "]"

def jsonGroups (gs : List (List Nat)) : String := "[" ++ ",".intercalate (gs.map jsonNats) ++ "]"

def masks (n : Nat) : List Nat :=
  let pairs := (List.range n).flatMap fun a => ((List.range n).filter (a < ·)).map fun b => pairBit n a b
  (List.range (2 ^ pairs.length)).map fun bits =>
    (List.range pairs.length).foldl (fun acc i =>
      if (bits >>> i) % 2 == 1 then acc ||| (1 <<< pairs.getD i 0) else acc) 0

def row (n mask size maxGroups : Nat) : String :=
  "{\"n\":" ++ toString n ++ ",\"mask\":" ++ toString mask ++ ",\"size\":" ++ toString size
    ++ ",\"max\":" ++ toString maxGroups ++ ",\"groups\":"
    ++ jsonGroups (planGroups (accepts n mask) size maxGroups (List.range n)) ++ "}"

def rows : List String :=
  (List.range 6).flatMap fun n => (masks n).flatMap fun mask =>
    [2, 3, 4].flatMap fun size => [0, 1, 2, 3].map fun maxGroups => row n mask size maxGroups

def main : IO Unit := do
  IO.println ("{\"plans\":[" ++ ",".intercalate rows ++ "]}")
