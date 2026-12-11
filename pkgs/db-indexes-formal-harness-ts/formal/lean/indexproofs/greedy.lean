import indexproofs.coverage

namespace indexproofs

def WellFormed (cs : List Shape) : Prop := ∀ c ∈ cs, c.key ≠ []

theorem greedy_mono {kept cs : List Shape} {k : Shape} (hk : k ∈ kept) :
    k ∈ greedy kept cs := by
  induction cs generalizing kept with
  | nil => simpa [greedy] using hk
  | cons c cs ih =>
    simp only [greedy]
    split
    · exact ih hk
    · exact ih (List.mem_append_left _ hk)

theorem greedy_sub {kept cs : List Shape} {k : Shape} (hk : k ∈ greedy kept cs) :
    k ∈ kept ∨ k ∈ cs := by
  induction cs generalizing kept with
  | nil => simpa [greedy] using hk
  | cons c cs ih =>
    simp only [greedy] at hk
    split at hk
    · rcases ih hk with h | h
      · exact Or.inl h
      · exact Or.inr (List.mem_cons_of_mem _ h)
    · rcases ih hk with h | h
      · rcases List.mem_append.mp h with h | h
        · exact Or.inl h
        · simp at h
          exact Or.inr (h ▸ List.mem_cons_self)
      · exact Or.inr (List.mem_cons_of_mem _ h)

theorem greedy_covers {kept cs : List Shape} (hwf : WellFormed cs) :
    ∀ c ∈ cs, ∃ k ∈ greedy kept cs, serves k.index c = true := by
  induction cs generalizing kept with
  | nil => intro c hc; simp at hc
  | cons c cs ih =>
    have hwf' : WellFormed cs := fun x hx => hwf x (List.mem_cons_of_mem _ hx)
    intro x hx
    simp only [greedy]
    rcases List.mem_cons.mp hx with rfl | hx
    · split
      · rename_i hany
        obtain ⟨k, hk, hs⟩ := List.any_eq_true.mp hany
        exact ⟨k, greedy_mono hk, hs⟩
      · exact ⟨x, greedy_mono (List.mem_append_right _ List.mem_cons_self),
          serves_self x (hwf x List.mem_cons_self)⟩
    · split
      · exact ih hwf' x hx
      · exact ih hwf' x hx

theorem greedy_nodup {kept cs : List Shape} (hwf : WellFormed cs) (hnd : kept.Nodup) :
    (greedy kept cs).Nodup := by
  induction cs generalizing kept with
  | nil => simpa [greedy] using hnd
  | cons c cs ih =>
    have hwf' : WellFormed cs := fun x hx => hwf x (List.mem_cons_of_mem _ hx)
    simp only [greedy]
    split
    · exact ih hwf' hnd
    · rename_i hany
      apply ih hwf'
      have hnot : c ∉ kept := by
        intro hc
        apply hany
        exact List.any_eq_true.mpr ⟨c, hc, serves_self c (hwf c List.mem_cons_self)⟩
      rw [List.nodup_append]
      refine ⟨hnd, by simp, ?_⟩
      intro a ha b hb
      simp at hb
      subst hb
      intro hab
      exact hnot (hab ▸ ha)

end indexproofs
