import sessionproofs.model

namespace sessionproofs

theorem compact_preserves_fold (prev next : Sessions) (h : AppendOnly prev next) :
    apply prev (compact prev next) = next := by
  unfold compact
  cases hb : prev.current with
  | none =>
    cases happ : appended prev next <;> simp [apply]
  | some b =>
    cases ha : next.current with
    | none =>
      cases happ : appended prev next <;> simp [apply]
    | some a =>
      cases happ : appended prev next with
      | none => simp [apply]
      | some xs =>
        simp only [appended, hb, ha] at happ
        split at happ
        · rename_i hc
          simp only [Bool.and_eq_true, decide_eq_true_eq] at hc
          obtain ⟨⟨⟨hid, hlen⟩, _⟩, _⟩ := hc
          obtain ⟨⟨t, ht⟩, hhist⟩ := h b a hb ha hid
          have hxs : xs = t := by
            cases happ
            rw [ht, List.drop_left]
          subst hxs
          have hh := hhist hlen
          cases prev with
          | mk pc ph =>
            cases next with
            | mk nc nh =>
              simp only at hb ha hh
              subst hb ha hh
              simp [apply, hid, ← ht]
        · cases happ

theorem compact_progressed_base (prev next : Sessions) (p : Progress) (b : Session)
    (hb : prev.current = some b) (hc : compact prev next = .progressed p) :
    p.base = b.moves.length ∧ p.game.id = b.id := by
  unfold compact at hc
  cases happ : appended prev next with
  | none => simp [happ] at hc
  | some xs =>
    cases ha : next.current with
    | none => simp [happ, hb, ha] at hc
    | some a =>
      simp [happ, hb, ha] at hc
      subst hc
      simp only [appended, hb, ha] at happ
      split at happ
      · rename_i hcond
        simp only [Bool.and_eq_true, decide_eq_true_eq] at hcond
        exact ⟨rfl, hcond.1.1.1.symm⟩
      · cases happ

end sessionproofs
