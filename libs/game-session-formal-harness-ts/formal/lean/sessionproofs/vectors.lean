import sessionproofs.model

open sessionproofs

def lists (xs : List Nat) : Nat → List (List Nat)
  | 0 => [[]]
  | n + 1 => [[]] ++ xs.flatMap (fun x => (lists xs n).map (x :: ·))

def jsonNats (xs : List Nat) : String := "[" ++ ",".intercalate (xs.map toString) ++ "]"

def small : List (List Nat) := (lists [1, 2, 3] 3).eraseDups

def sessionsOf (id : Nat) (moves : List Nat) (history : Nat) : Sessions :=
  ⟨some ⟨id, moves, 0⟩, (List.range history).map fun h => ⟨100 + h, [], 0⟩⟩

def eventJson : Event → String
  | .changed _ => "null"
  | .progressed p => "{\"base\":" ++ toString p.base ++ ",\"moves\":" ++ jsonNats p.moves ++ "}"

def foldedMoves (s : Sessions) : String :=
  match s.current with
  | some c => jsonNats c.moves
  | none => "null"

def row (b a : List Nat) (sameId : Bool) (history : Nat) : String :=
  let prev := sessionsOf 1 b 0
  let next := sessionsOf (if sameId then 1 else 2) a history
  let event := compact prev next
  "{\"before\":" ++ jsonNats b ++ ",\"after\":" ++ jsonNats a ++ ",\"sameId\":" ++ toString sameId
    ++ ",\"history\":" ++ toString history ++ ",\"progressed\":" ++ eventJson event
    ++ ",\"folded\":" ++ foldedMoves (apply prev event) ++ "}"

def rows : List String :=
  small.flatMap fun b => small.flatMap fun a =>
    [true, false].flatMap fun same => [0, 1].map fun h => row b a same h

def main : IO Unit := do
  IO.println ("[" ++ ",".intercalate rows ++ "]")
