namespace mmproofs

variable {α : Type}

def extend (acc : α → α → Bool) : Nat → List α → List α → Option (List α)
  | 0, group, _ => some group
  | _ + 1, _, [] => none
  | n + 1, group, next :: rest =>
    if (rest.filter (acc next)).length < n then extend acc (n + 1) group rest
    else
      match extend acc n (group ++ [next]) (rest.filter (acc next)) with
      | some g => some g
      | none => extend acc (n + 1) group rest
termination_by n _ rem => (n, rem.length)
decreasing_by
  all_goals simp_wf
  all_goals first
    | (apply Prod.Lex.right; simp)
    | (apply Prod.Lex.left; omega)

def completeGroup (acc : α → α → Bool) (size : Nat) (first : α) (remaining : List α) :
    Option (List α) :=
  extend acc (size - 1) [first] remaining

def planAux [DecidableEq α] (acc : α → α → Bool) (size : Nat) : Nat → List α → List α → List (List α)
  | 0, _, _ => []
  | _ + 1, [], _ => []
  | m + 1, first :: rest, taken =>
    if first ∈ taken then planAux acc size (m + 1) rest taken
    else
      match completeGroup acc size first (rest.filter (fun c => decide (c ∉ taken) && acc first c)) with
      | none => planAux acc size (m + 1) rest taken
      | some g => g :: planAux acc size m rest (taken ++ g)

def planGroups [DecidableEq α] (acc : α → α → Bool) (size maxGroups : Nat) (candidates : List α) : List (List α) :=
  planAux acc size maxGroups candidates []

def Accepted (acc : α → α → Bool) (g : List α) : Prop := g.Pairwise (fun a b => acc a b = true)

end mmproofs
