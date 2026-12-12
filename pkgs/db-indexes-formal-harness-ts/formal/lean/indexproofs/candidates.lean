import indexproofs.coverage

namespace indexproofs

theorem dedup_head (l : List Col) : (dedup l).head? = l.head? := by
  cases l <;> rfl

theorem filter_const_true (l : List Col) : l.filter (fun _ => true) = l := by
  induction l with
  | nil => rfl
  | cons x xs ih => simp [List.filter, ih]

theorem dedup_nil_iff (l : List Col) : dedup l = [] ↔ l = [] := by
  cases l <;> simp [dedup]

theorem candidate_shape {p : Path} {s : Shape} (h : candidate p = some s) : s = p.shape := by
  unfold candidate at h
  split at h
  · cases h
  · exact (Option.some.inj h).symm

theorem candidate_key_ne_nil {p : Path} {s : Shape} (h : candidate p = some s) : s.key ≠ [] := by
  have hs := candidate_shape h
  subst hs
  unfold candidate at h
  split at h
  · cases h
  · rename_i hc
    simp only [Bool.or_eq_true, not_or, List.isEmpty_iff] at hc
    exact hc.1

theorem candidate_not_pk_led {p : Path} {s : Shape} (h : candidate p = some s) :
    s.key.head? ≠ some pk := by
  have hs := candidate_shape h
  subst hs
  unfold candidate at h
  split at h
  · cases h
  · rename_i hc
    simp only [Bool.or_eq_true, not_or] at hc
    have hpk : pkServed p = false := Bool.eq_false_iff.mpr hc.2
    simp only [pkServed, Bool.or_eq_false_iff, Bool.and_eq_false_iff] at hpk
    obtain ⟨hnotin, hrest⟩ := hpk
    cases heq : p.eq with
    | cons x xs =>
      simp only [Path.shape, Shape.key, heq, dedup, List.cons_append, List.head?_cons,
        ne_eq, Option.some.injEq]
      intro hx
      subst hx
      simp [heq] at hnotin
    | nil =>
      simp only [heq, List.isEmpty_nil, Bool.true_eq_false, false_or] at hrest
      simp only [Path.shape, Shape.key, heq, dedup, List.nil_append, List.contains_nil,
        Bool.not_false]
      rw [filter_const_true, dedup_head]
      intro hh
      cases hr : p.range with
      | cons y ys =>
        simp [Path.sorted, hr] at hh hrest
        exact hrest hh
      | nil =>
        cases ho : p.order with
        | nil => simp [Path.sorted, hr, ho] at hh
        | cons z zs =>
          have hz : z ≠ pk := by simpa [hr, ho] using hrest
          simp [Path.sorted, hr, ho, hz] at hh

end indexproofs
