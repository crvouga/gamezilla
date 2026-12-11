import mmproofs.extend

namespace mmproofs

variable {α : Type} [DecidableEq α]

theorem plan_members (acc : α → α → Bool) (size : Nat) :
    ∀ (cands : List α) (m : Nat) (taken g : List α), g ∈ planAux acc size m cands taken →
      ∀ x ∈ g, x ∈ cands ∧ x ∉ taken := by
  intro cands
  induction cands with
  | nil => intro m taken g h; cases m <;> simp [planAux] at h
  | cons first rest ih =>
    intro m taken g h
    cases m with
    | zero => simp [planAux] at h
    | succ m =>
      simp only [planAux] at h
      split at h
      · intro x hx
        have := ih _ _ _ h x hx
        exact ⟨List.mem_cons_of_mem _ this.1, this.2⟩
      · rename_i hfirst
        split at h
        · intro x hx
          have := ih _ _ _ h x hx
          exact ⟨List.mem_cons_of_mem _ this.1, this.2⟩
        · rename_i g' hg'
          rcases List.mem_cons.mp h with rfl | h
          · obtain ⟨ext, he, _, hs, _⟩ := extend_sound acc _ _ _ _ hg'
            intro x hx
            rw [he] at hx
            rcases List.mem_append.mp hx with hx | hx
            · simp at hx
              subst hx
              exact ⟨List.mem_cons_self, hfirst⟩
            · have := hs.subset hx
              simp [List.mem_filter] at this
              exact ⟨List.mem_cons_of_mem _ this.1, this.2.1⟩
          · intro x hx
            have := ih _ _ _ h x hx
            refine ⟨List.mem_cons_of_mem _ this.1, ?_⟩
            intro ht
            exact this.2 (List.mem_append_left _ ht)

theorem plan_accepted (acc : α → α → Bool) (size : Nat) :
    ∀ (cands : List α) (m : Nat) (taken g : List α), g ∈ planAux acc size m cands taken →
      Accepted acc g := by
  intro cands
  induction cands with
  | nil => intro m taken g h; cases m <;> simp [planAux] at h
  | cons first rest ih =>
    intro m taken g h
    cases m with
    | zero => simp [planAux] at h
    | succ m =>
      simp only [planAux] at h
      split at h
      · exact ih _ _ _ h
      · split at h
        · exact ih _ _ _ h
        · rename_i g' hg'
          rcases List.mem_cons.mp h with rfl | h
          · obtain ⟨ext, he, _, hs, ha⟩ := extend_sound acc _ _ _ _ hg'
            rw [he]
            refine List.Pairwise.cons ?_ ha
            intro y hy
            have := hs.subset hy
            simp [List.mem_filter] at this
            exact this.2.2
          · exact ih _ _ _ h

theorem plan_group_size (acc : α → α → Bool) (size : Nat) (hsize : 1 ≤ size) :
    ∀ (cands : List α) (m : Nat) (taken g : List α), g ∈ planAux acc size m cands taken →
      g.length = size := by
  intro cands
  induction cands with
  | nil => intro m taken g h; cases m <;> simp [planAux] at h
  | cons first rest ih =>
    intro m taken g h
    cases m with
    | zero => simp [planAux] at h
    | succ m =>
      simp only [planAux] at h
      split at h
      · exact ih _ _ _ h
      · split at h
        · exact ih _ _ _ h
        · rename_i g' hg'
          rcases List.mem_cons.mp h with rfl | h
          · obtain ⟨ext, he, hl, _, _⟩ := extend_sound acc _ _ _ _ hg'
            rw [he]
            simp [hl]
            omega
          · exact ih _ _ _ h

theorem plan_bounded (acc : α → α → Bool) (size : Nat) :
    ∀ (cands : List α) (m : Nat) (taken : List α),
      (planAux acc size m cands taken).length ≤ m := by
  intro cands
  induction cands with
  | nil => intro m taken; cases m <;> simp [planAux]
  | cons first rest ih =>
    intro m taken
    cases m with
    | zero => simp [planAux]
    | succ m =>
      simp only [planAux]
      split
      · exact ih _ _
      · split
        · exact ih _ _
        · rename_i g' _
          simp only [List.length_cons]
          have := ih m (taken ++ g')
          omega

theorem plan_disjoint (acc : α → α → Bool) (size : Nat) :
    ∀ (cands : List α) (m : Nat) (taken : List α), cands.Nodup →
      (planAux acc size m cands taken).flatten.Nodup := by
  intro cands
  induction cands with
  | nil => intro m taken _; cases m <;> simp [planAux]
  | cons first rest ih =>
    intro m taken hnd
    have hfirst := (List.nodup_cons.mp hnd).1
    have hrest := (List.nodup_cons.mp hnd).2
    cases m with
    | zero => simp [planAux]
    | succ m =>
      simp only [planAux]
      split
      · exact ih _ _ hrest
      · split
        · exact ih _ _ hrest
        · rename_i g' hg'
          obtain ⟨ext, he, _, hs, _⟩ := extend_sound acc _ _ _ _ hg'
          have hsub : ext.Sublist rest := hs.trans List.filter_sublist
          rw [List.flatten_cons, List.nodup_append]
          refine ⟨?_, ih _ _ hrest, ?_⟩
          · rw [he]
            exact List.nodup_cons.mpr ⟨fun h => hfirst (hsub.subset h), hrest.sublist hsub⟩
          · intro a ha b hb hab
            subst hab
            obtain ⟨l, hl, hal⟩ := List.mem_flatten.mp hb
            have := plan_members acc size rest m _ l hl a hal
            exact this.2 (List.mem_append_right _ ha)

theorem plan_complete (acc : α → α → Bool) (size : Nat) (hsize : 1 ≤ size) (m : Nat) :
    ∀ (cands taken clique : List α), clique.Sublist cands → clique.length = size →
      Accepted acc clique → (∀ x ∈ clique, x ∉ taken) →
      planAux acc size (m + 1) cands taken ≠ [] := by
  intro cands
  induction cands with
  | nil =>
    intro taken clique hs hl _ _
    have := hs.length_le
    simp only [List.length_nil] at this
    omega
  | cons first rest ih =>
    intro taken clique hs hl ha hfree
    simp only [planAux]
    split
    · rename_i htaken
      cases hs with
      | cons _ hs' => exact ih taken clique hs' hl ha hfree
      | cons_cons _ _ => exact absurd htaken (hfree first List.mem_cons_self)
    · split
      · rename_i hnone
        cases hs with
        | cons _ hs' => exact ih taken clique hs' hl ha hfree
        | cons_cons _ hs' =>
          rename_i tail
          exfalso
          have hpair := List.pairwise_cons.mp ha
          have hkeep : ∀ y ∈ tail, (decide (y ∉ taken) && acc first y) = true := by
            intro y hy
            simp only [Bool.and_eq_true, decide_eq_true_eq]
            exact ⟨hfree y (List.mem_cons_of_mem _ hy), hpair.1 y hy⟩
          have hfilter :
              tail.Sublist (rest.filter (fun c => decide (c ∉ taken) && acc first c)) := by
            have := hs'.filter (fun c => decide (c ∉ taken) && acc first c)
            rwa [List.filter_eq_self.mpr hkeep] at this
          have hlen : tail.length = size - 1 := by
            simp at hl
            omega
          obtain ⟨g, hg⟩ := extend_complete acc (size - 1) [first] _ tail hfilter hlen hpair.2
          simp only [completeGroup] at hnone
          rw [hnone] at hg
          cases hg
      · simp

theorem planGroups_sound (acc : α → α → Bool) (size maxGroups : Nat) (hsize : 1 ≤ size)
    (cands : List α) (hnd : cands.Nodup) :
    (∀ g ∈ planGroups acc size maxGroups cands,
        g.length = size ∧ Accepted acc g ∧ ∀ x ∈ g, x ∈ cands) ∧
      (planGroups acc size maxGroups cands).flatten.Nodup ∧
      (planGroups acc size maxGroups cands).length ≤ maxGroups := by
  refine ⟨?_, plan_disjoint acc size cands maxGroups [] hnd, plan_bounded acc size cands maxGroups []⟩
  intro g hg
  exact ⟨plan_group_size acc size hsize cands maxGroups [] g hg,
    plan_accepted acc size cands maxGroups [] g hg,
    fun x hx => (plan_members acc size cands maxGroups [] g hg x hx).1⟩

theorem planGroups_finds_group (acc : α → α → Bool) (size maxGroups : Nat) (hsize : 1 ≤ size)
    (hmax : 1 ≤ maxGroups) (cands clique : List α) (hs : clique.Sublist cands)
    (hl : clique.length = size) (ha : Accepted acc clique) :
    planGroups acc size maxGroups cands ≠ [] := by
  obtain ⟨m, rfl⟩ : ∃ m, maxGroups = m + 1 := ⟨maxGroups - 1, by omega⟩
  exact plan_complete acc size hsize m cands [] clique hs hl ha (fun _ _ h => by simp at h)

end mmproofs
