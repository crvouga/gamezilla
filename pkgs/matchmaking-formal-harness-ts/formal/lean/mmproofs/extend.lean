import mmproofs.model

namespace mmproofs

variable {α : Type}

theorem extend_sound (acc : α → α → Bool) :
    ∀ (n : Nat) (group rem g : List α), extend acc n group rem = some g →
      ∃ ext, g = group ++ ext ∧ ext.length = n ∧ ext.Sublist rem ∧ Accepted acc ext := by
  intro n
  induction n with
  | zero =>
    intro group rem g h
    simp [extend] at h
    exact ⟨[], by simp [h], rfl, List.nil_sublist _, List.Pairwise.nil⟩
  | succ n ihn =>
    intro group rem
    induction rem with
    | nil => intro g h; simp [extend] at h
    | cons next rest ihr =>
      intro g h
      rw [extend] at h
      split at h
      · obtain ⟨ext, he, hl, hs, ha⟩ := ihr g h
        exact ⟨ext, he, hl, hs.cons next, ha⟩
      · split at h
        · rename_i g' hg'
          simp at h
          subst h
          obtain ⟨ext, he, hl, hs, ha⟩ := ihn _ _ _ hg'
          refine ⟨next :: ext, by simp [he], by simp [hl], ?_, ?_⟩
          · exact (hs.trans List.filter_sublist).cons_cons next
          · refine List.Pairwise.cons ?_ ha
            intro y hy
            have := hs.subset hy
            simp [List.mem_filter] at this
            exact this.2
        · obtain ⟨ext, he, hl, hs, ha⟩ := ihr g h
          exact ⟨ext, he, hl, hs.cons next, ha⟩

theorem extend_complete (acc : α → α → Bool) :
    ∀ (n : Nat) (group rem ext : List α), ext.Sublist rem → ext.length = n →
      Accepted acc ext → ∃ g, extend acc n group rem = some g := by
  intro n
  induction n with
  | zero => intro group rem ext _ _ _; exact ⟨group, by simp [extend]⟩
  | succ n ihn =>
    intro group rem
    induction rem with
    | nil =>
      intro ext hs hl _
      have := hs.length_le
      simp only [List.length_nil] at this
      omega
    | cons next rest ihr =>
      intro ext hs hl ha
      rw [extend]
      cases hs with
      | cons _ hs' =>
        have hrest := ihr ext hs' hl ha
        split
        · exact hrest
        · split
          · exact ⟨_, rfl⟩
          · exact hrest
      | cons_cons _ hs' =>
        rename_i tail
        have hpair := List.pairwise_cons.mp ha
        have hfilter : tail.Sublist (rest.filter (acc next)) := by
          have := hs'.filter (acc next)
          rwa [List.filter_eq_self.mpr (fun y hy => hpair.1 y hy)] at this
        have hlen : tail.length = n := by simpa using hl
        have hnot : ¬ (rest.filter (acc next)).length < n := by
          have := hfilter.length_le
          omega
        split
        · contradiction
        · obtain ⟨g', hg'⟩ := ihn (group ++ [next]) _ tail hfilter hlen hpair.2
          rw [hg']
          exact ⟨g', rfl⟩

end mmproofs
