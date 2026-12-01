import DbSchema.Converge

namespace DbSchema

def WFDecl (N : Nat) (decl : Declared) : Prop :=
  4 ≤ N ∧ ∀ d, d ∈ decl →
    (∀ n, N ≤ n → d.cols n = none ∧ d.retired n = none)
    ∧ (∀ n, n < 4 → d.cols n = none ∧ d.retired n = none)
    ∧ (∀ n, d.cols n ≠ none → d.retired n = none)

def appOf (N : Nat) (decl : Declared) : App :=
  ⟨decl.map (fun d =>
    (d.name, (List.range N).filterMap (fun n => (d.desiredTy n).map (fun ty => (n, ty)))))⟩

def Evolves (prev next : Declared) : Prop :=
  ∀ d, d ∈ prev → ∃ d', d' ∈ next ∧ d'.name = d.name
    ∧ (∀ n ty, d.desiredTy n = some ty → d'.desiredTy n = some ty ∨ d'.retired n = some ty)
    ∧ (∀ n ty, d.retired n = some ty → d'.retired n = some ty)

theorem Evolves.refl (decl : Declared) : Evolves decl decl :=
  fun d hd => ⟨d, hd, rfl, fun _ _ h => Or.inl h, fun _ _ h => h⟩

theorem Evolves.trans {a b c : Declared} (h1 : Evolves a b) (h2 : Evolves b c) : Evolves a c := by
  intro d hd
  obtain ⟨d1, hd1, hn1, p1, r1⟩ := h1 d hd
  obtain ⟨d2, hd2, hn2, p2, r2⟩ := h2 d1 hd1
  refine ⟨d2, hd2, hn2.trans hn1, ?_, fun n ty h => r2 n ty (r1 n ty h)⟩
  intro n ty h
  rcases p1 n ty h with h' | h'
  · exact p2 n ty h'
  · exact Or.inr (r2 n ty h')

theorem desiredTy_none_of_ge {N : Nat} {decl : Declared} (wf : WFDecl N decl) {d : DTable}
    (hd : d ∈ decl) {n : Nat} (hn : N ≤ n) : d.desiredTy n = none := by
  obtain ⟨h4, hall⟩ := wf
  obtain ⟨hge, _, _⟩ := hall d hd
  have hm : managedTy n = none := by
    unfold managedTy
    have : n ≠ idName := by unfold idName; omega
    have h1 : n ≠ createdAtName := by unfold createdAtName; omega
    have h2 : n ≠ updatedAtName := by unfold updatedAtName; omega
    have h3 : n ≠ deletedAtName := by unfold deletedAtName; omega
    simp [this, h1, h2, h3]
  unfold DTable.desiredTy
  rw [hm]
  simp [(hge n hn).1]

theorem lt_four_of_managed {n : Nat} (h : managedTy n ≠ none) : n < 4 := by
  unfold managedTy at h
  by_cases a : n = idName
  · unfold idName at a
    omega
  · by_cases b : n = createdAtName ∨ n = updatedAtName ∨ n = deletedAtName
    · unfold createdAtName updatedAtName deletedAtName at b
      omega
    · simp [a, b] at h

theorem desiredTy_none_of_retired {N : Nat} {decl : Declared} (wf : WFDecl N decl)
    {d : DTable} (hd : d ∈ decl) {n : Nat} {ty : Ty} (h : d.retired n = some ty) :
    d.desiredTy n = none := by
  obtain ⟨_, hall⟩ := wf
  obtain ⟨_, hlow, hdisj⟩ := hall d hd
  unfold DTable.desiredTy
  have hm : managedTy n = none := by
    cases hm : managedTy n with
    | none => rfl
    | some _ =>
        have hlt := lt_four_of_managed (by rw [hm]; simp)
        have := (hlow n hlt).2
        rw [this] at h
        cases h
  rw [hm]
  by_cases hc : d.cols n = none
  · simp [hc]
  · have := hdisj n hc
    rw [this] at h
    cases h

theorem satisfies_supports {N : Nat} {prev next : Declared} {db : Db}
    (wf : WFDecl N next) (ev : Evolves prev next) (s : Satisfies N next db) :
    Supports (appOf N prev) db := by
  obtain ⟨hsat, _⟩ := s
  obtain ⟨h4, hall⟩ := wf
  intro t cs hmem
  simp only [appOf, List.mem_map] at hmem
  obtain ⟨d, hdprev, hpair⟩ := hmem
  obtain ⟨rfl, rfl⟩ := Prod.mk.inj hpair
  obtain ⟨d', hd'next, hname, pdes, pret⟩ := ev d hdprev
  obtain ⟨tb, htb, c1, c2, c3, c4, c5⟩ := hsat d' hd'next
  rw [hname] at htb
  refine ⟨tb, htb, ?_, ?_⟩
  · intro c ty hcy
    simp only [List.mem_filterMap, List.mem_range] at hcy
    obtain ⟨n, hnN, hty⟩ := hcy
    cases hdes : d.desiredTy n with
    | none => simp [hdes] at hty
    | some ty0 =>
        simp [hdes] at hty
        obtain ⟨rfl, rfl⟩ := hty
        obtain ⟨_, _, hdisj⟩ := hall d' hd'next
        rcases pdes n ty0 hdes with h | h
        · obtain ⟨col, hc, hty', _⟩ := c1 n hnN ty0 h
          exact ⟨col, hc, hty'⟩
        · have hnone : d'.desiredTy n = none :=
            desiredTy_none_of_retired ⟨h4, hall⟩ hd'next h
          obtain ⟨col, hc, hty', _⟩ := c2 n hnN hnone ty0 h
          exact ⟨col, hc, hty'⟩
  · intro n col hcol hnot
    by_cases hnN : n < N
    · cases hd : d'.desiredTy n with
      | some ty =>
          obtain ⟨col', hc', _, _, hid, hnid⟩ := c1 n hnN ty hd
          rw [hcol] at hc'
          cases hc'
          by_cases hn0 : n = idName
          · exfalso
            apply hnot (idName, Ty.text)
            · simp only [List.mem_filterMap, List.mem_range]
              refine ⟨idName, by unfold idName; omega, ?_⟩
              have : d.desiredTy idName = some Ty.text := by
                unfold DTable.desiredTy managedTy
                simp [idName]
              simp [this]
            · exact hn0.symm
          · exact hnid hn0
      | none =>
          cases hr : d'.retired n with
          | none => have := c3 n hd hr; rw [hcol] at this; cases this
          | some ty =>
              obtain ⟨col', hc', _, _, hnul⟩ := c2 n hnN hd ty hr
              rw [hcol] at hc'
              cases hc'
              exact hnul
    · exfalso
      have hge : N ≤ n := Nat.le_of_not_lt hnN
      have hd1 := desiredTy_none_of_ge ⟨h4, hall⟩ hd'next hge
      have := c3 n hd1 ((hall d' hd'next).1 n hge).2
      rw [hcol] at this
      cases this

theorem older_never_downgrades {N : Nat} {next : Declared} {db : Db} {ops : List Op}
    {st' : St} (wf : WFDecl N next) (s : Satisfies N next db)
    (hrun : run ops (St.initial db) = some st') :
    Supports (appOf N next) st'.db := by
  exact run_supports hrun (satisfies_supports wf (Evolves.refl next) s)

end DbSchema
