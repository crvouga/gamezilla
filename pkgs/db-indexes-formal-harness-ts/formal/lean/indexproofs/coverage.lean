import indexproofs.model

namespace indexproofs

theorem predServes_self (p : Option Nat) : predServes p p = true := by
  cases p <;> simp [predServes]

theorem predServes_trans {a b c : Option Nat} (hab : predServes a b = true)
    (hbc : predServes b c = true) : predServes a c = true := by
  cases a with
  | none => simp [predServes]
  | some x =>
    cases b with
    | none => simp [predServes] at hab
    | some y =>
      simp [predServes] at hab hbc ⊢
      subst hab
      exact hbc

theorem serves_self (s : Shape) (h : s.key ≠ []) : serves s.index s = true := by
  have hn : s.key.length ≠ 0 := by
    intro hz
    exact h (List.length_eq_zero_iff.mp hz)
  simp only [serves, Shape.index, keyServes, predServes_self, beq_self_eq_true, Bool.and_true,
    Bool.true_and, Bool.and_eq_true, List.take_length, Nat.le_refl, decide_true, bne_iff_ne,
    beq_iff_eq]
  refine ⟨⟨hn, ?_⟩, ?_⟩
  · simp [Shape.key, List.all_eq_true]
  · simp [Shape.key]

theorem take_of_prefix {l₁ l₂ : List Col} (hp : l₁ <+: l₂) {n : Nat} (hn : n ≤ l₁.length) :
    l₂.take n = l₁.take n := by
  obtain ⟨t, rfl⟩ := hp
  exact (List.take_append_of_le_length hn)

theorem serves_of_prefix {ix d : Index} {s : Shape} (hcov : PrefixCovers d ix)
    (hs : serves ix s = true) : serves d s = true := by
  obtain ⟨ht, hp, hpre⟩ := hcov
  simp only [serves, Bool.and_eq_true, beq_iff_eq] at hs ⊢
  obtain ⟨⟨hst, hsp⟩, hk⟩ := hs
  refine ⟨⟨by rw [ht]; exact hst, predServes_trans hp hsp⟩, ?_⟩
  simp only [keyServes, Bool.and_eq_true, decide_eq_true_eq] at hk ⊢
  obtain ⟨⟨⟨hn, hlen⟩, hall⟩, hrest⟩ := hk
  have heq : d.cols.take s.key.length = ix.cols.take s.key.length := take_of_prefix hpre hlen
  refine ⟨⟨⟨hn, Nat.le_trans hlen hpre.length_le⟩, ?_⟩, ?_⟩
  · rw [heq]; exact hall
  · rw [heq]; exact hrest

end indexproofs
