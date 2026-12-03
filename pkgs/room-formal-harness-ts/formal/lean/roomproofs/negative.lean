import roomproofs.dedup

namespace roomproofs

def poisonGame : Game Nat Nat Nat :=
  { initial := 0
    handle := fun _ c _ => if c = 0 then none else some [c]
    reduce := fun s e => s + e
    audience := fun _ => none
    authorized := fun _ _ => true
    availability := fun _ _ _ => some [1] }

def poisonStart : Server Nat Nat := register (Server.init poisonGame) ⟨7, 5, View.full⟩

def poisoned : Server Nat Nat := (clientCommandG poisonGame false poisonStart 10 7 5 4 0 0).1

theorem unguarded_client_can_claim_system_id :
    mintId 0 = 4 ∧ (poisoned.store.dedup 4).isSome = true :=
  ⟨rfl, rfl⟩

theorem class_guard_blocks_system_id_claim :
    ((clientCommand poisonGame poisonStart 10 7 5 4 0 0).1.store.dedup 4).isSome = false :=
  rfl

theorem unchecked_system_commit_diverges :
    (mintCommandG poisonGame false poisoned 11 true).state = 1 ∧
      (events (mintCommandG poisonGame false poisoned 11 true).store.log).foldl
        poisonGame.reduce poisonGame.initial = 0 :=
  ⟨rfl, rfl⟩

theorem checked_system_commit_fails_closed :
    (mintCommandG poisonGame true poisoned 11 true).state = 0 ∧
    (mintCommandG poisonGame true poisoned 11 true).store.log.length = 0 :=
  ⟨rfl, rfl⟩

end roomproofs
