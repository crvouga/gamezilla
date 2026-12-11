import indexproofs.greedy

namespace indexproofs

def Covers (srcs cur : List Shape) : Prop :=
  ∀ s ∈ srcs, ∃ k ∈ cur, serves k.index s = true

theorem prune_sublist (srcs : List Shape) :
    ∀ (vs cur : List Shape), List.Sublist (prune srcs vs cur) cur := by
  intro vs
  induction vs with
  | nil => intro cur; simp [prune]
  | cons v vs ih =>
    intro cur
    simp only [prune]
    split
    · exact (ih _).trans List.erase_sublist
    · exact ih cur

theorem covers_erase {srcs cur : List Shape} {v : Shape} (hcov : Covers srcs cur)
    (hrep : replaceable srcs v (cur.erase v) = true) : Covers srcs (cur.erase v) := by
  intro s hs
  obtain ⟨k, hk, hks⟩ := hcov s hs
  by_cases hkv : k = v
  · subst hkv
    have h := List.all_eq_true.mp hrep s hs
    simp only [hks, Bool.not_true, Bool.false_or] at h
    exact List.any_eq_true.mp h
  · exact ⟨k, (List.mem_erase_of_ne hkv).mpr hk, hks⟩

theorem prune_covers (srcs : List Shape) :
    ∀ (vs cur : List Shape), Covers srcs cur → Covers srcs (prune srcs vs cur) := by
  intro vs
  induction vs with
  | nil => intro cur h; simpa [prune] using h
  | cons v vs ih =>
    intro cur h
    simp only [prune]
    split
    · rename_i hcond
      simp only [Bool.and_eq_true] at hcond
      exact ih _ (covers_erase h hcond.2)
    · exact ih cur h

theorem necessary_sublist {srcs r cur : List Shape} {k : Shape} (hsub : List.Sublist r cur)
    (hnec : Necessary srcs cur k) : Necessary srcs r k := by
  obtain ⟨s, hs, hks, honly⟩ := hnec
  exact ⟨s, hs, hks, fun o ho => honly o ((hsub.erase k).subset ho)⟩

theorem prune_necessary_visited (srcs : List Shape) :
    ∀ (vs cur : List Shape), cur.Nodup →
      ∀ k ∈ prune srcs vs cur, k ∈ vs → Necessary srcs (prune srcs vs cur) k := by
  intro vs
  induction vs with
  | nil => intro cur _ k _ hv; simp at hv
  | cons v vs ih =>
    intro cur hnd k hk hv
    simp only [prune] at hk ⊢
    by_cases hc : (cur.contains v && replaceable srcs v (cur.erase v)) = true
    · simp only [hc, ↓reduceIte] at hk ⊢
      have hnd' : (cur.erase v).Nodup := hnd.sublist List.erase_sublist
      rcases List.mem_cons.mp hv with rfl | hv
      · have hin := (prune_sublist srcs vs (cur.erase k)).subset hk
        exact absurd hin (hnd.not_mem_erase)
      · exact ih _ hnd' k hk hv
    · simp only [hc, Bool.false_eq_true, ↓reduceIte] at hk ⊢
      rcases List.mem_cons.mp hv with rfl | hv
      · have hin : k ∈ cur := (prune_sublist srcs vs cur).subset hk
        have hrep : replaceable srcs k (cur.erase k) = false := by
          have hcon : cur.contains k = true := List.contains_iff_mem.mpr hin
          simp only [hcon, Bool.true_and, Bool.not_eq_true] at hc
          exact hc
        obtain ⟨s, hs, hfalse⟩ := List.all_eq_false.mp hrep
        simp only [Bool.not_eq_true, Bool.or_eq_false_iff, Bool.not_eq_false'] at hfalse
        apply necessary_sublist (prune_sublist srcs vs cur)
        refine ⟨s, hs, hfalse.1, fun o ho => ?_⟩
        cases h : serves o.index s
        · rfl
        · have hany : ((cur.erase k).any fun o => serves o.index s) = true :=
            List.any_eq_true.mpr ⟨o, ho, h⟩
          rw [hfalse.2] at hany
          exact absurd hany Bool.false_ne_true
      · exact ih cur hnd k hk hv

theorem prune_necessary (srcs vs cur : List Shape) (hnd : cur.Nodup)
    (hvisit : ∀ k ∈ cur, k ∈ vs) :
    ∀ k ∈ prune srcs vs cur, Necessary srcs (prune srcs vs cur) k := by
  intro k hk
  exact prune_necessary_visited srcs vs cur hnd k hk
    (hvisit k ((prune_sublist srcs vs cur).subset hk))

end indexproofs
