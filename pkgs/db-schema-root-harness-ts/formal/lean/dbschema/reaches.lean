import dbschema.failclosed

namespace DbSchema

def ColP (p : Col → Prop) (t n : Name) (db : Db) : Prop :=
  ∃ tb col, db.tables t = some tb ∧ tb.cols n = some col ∧ p col

def ColClosed (p : Col → Prop) (n : Name) : Prop :=
  (∀ x, p x → n ≠ idName → p { x with nullable := true })
  ∧ (∀ x, p x → p { x with narrow := false })
  ∧ (∀ x, p x → p { x with hasDefault := false })

theorem colP_setTable {p : Col → Prop} {t n u : Name} {db : Db} {tb' : Table}
    (h : ColP p t n db)
    (hu : u = t → ∀ tb col, db.tables t = some tb → tb.cols n = some col → p col →
      ∃ col', tb'.cols n = some col' ∧ p col') :
    ColP p t n (db.setTable u tb') := by
  obtain ⟨tb, col, htb, hc, hp⟩ := h
  by_cases hut : u = t
  · subst hut
    obtain ⟨col', hc', hp'⟩ := hu rfl tb col htb hc hp
    exact ⟨tb', col', setTable_same db u tb', hc', hp'⟩
  · exact ⟨tb, col, by rw [setTable_other db u t tb' (Ne.symm hut)]; exact htb, hc, hp⟩

theorem colP_updateCol {p : Col → Prop} {t n c : Name} {db : Db} {tb0 : Table}
    {f : Col → Col} (h : ColP p t n db) (h0 : db.tables t = some tb0)
    (hf : n = c → ∀ col, tb0.cols c = some col → p col → p (f col)) :
    ColP p t n (db.setTable t (updateCol tb0 c f)) := by
  apply colP_setTable h
  intro _ tb col htb hc hp
  rw [h0] at htb
  cases htb
  by_cases hnc : n = c
  · subst hnc
    exact ⟨f col, by simp [updateCol, hc], hf rfl col hc hp⟩
  · exact ⟨col, by simp [updateCol, hnc, hc], hp⟩

theorem step_colP {p : Col → Prop} {t n : Name} {op : Op} {st st' : St}
    (h : step op st = some st') (hcl : ColClosed p n) (hp : ColP p t n st.db) :
    ColP p t n st'.db := by
  obtain ⟨cN, cW, cD⟩ := hcl
  cases op with
  | createTable u cols uniques =>
      simp only [step] at h
      split at h
      · rename_i hg
        cases h
        apply colP_setTable hp
        intro hut tb _ htb _ _
        subst hut
        rw [hg.1] at htb
        cases htb
      · cases h
  | addColumn u c ty =>
      simp only [step] at h
      split at h
      · cases h
      · rename_i tb0 htb0
        split at h
        · rename_i hg
          cases h
          apply colP_setTable hp
          intro hut tb col htb hc hpc
          subst hut
          rw [htb0] at htb
          cases htb
          have hnone : tb0.cols c = none := by simpa [hasCol] using hg.2
          have hne : n ≠ c := by
            intro e
            subst e
            rw [hnone] at hc
            cases hc
          exact ⟨col, by simp [upd, hne, hc], hpc⟩
        · cases h
  | backfill u c e =>
      simp only [step] at h
      split at h
      · cases h
      · rename_i tb0 htb0
        split at h
        · cases h
          apply colP_setTable hp
          intro hut tb col htb hc hpc
          subst hut
          rw [htb0] at htb
          cases htb
          exact ⟨col, hc, hpc⟩
        · cases h
  | createIndex u cols =>
      simp only [step] at h
      split at h
      · cases h
      · split at h
        · cases h
          exact hp
        · cases h
  | dropInvalidIndex u cols =>
      simp only [step] at h
      split at h
      · cases h
        exact hp
      · cases h
  | dropNotNull u c =>
      simp only [step] at h
      split at h
      · cases h
      · rename_i tb0 htb0
        split at h
        · cases h
        · rename_i col0 hcol0
          split at h
          · rename_i hg
            cases h
            by_cases hut : u = t
            · subst hut
              apply colP_updateCol hp htb0
              intro hnc col _ hpc
              apply cN col hpc
              subst hnc
              simpa using hg.1
            · apply colP_setTable hp
              intro e
              exact absurd e hut
          · cases h
  | widenInteger u c =>
      simp only [step] at h
      split at h
      · cases h
      · rename_i tb0 htb0
        split at h
        · cases h
        · split at h
          · cases h
            by_cases hut : u = t
            · subst hut
              apply colP_updateCol hp htb0
              intro _ col _ hpc
              exact cW col hpc
            · apply colP_setTable hp
              intro e
              exact absurd e hut
          · cases h
  | dropDefault u c =>
      simp only [step] at h
      split at h
      · cases h
      · rename_i tb0 htb0
        split at h
        · cases h
        · split at h
          · cases h
            by_cases hut : u = t
            · subst hut
              apply colP_updateCol hp htb0
              intro _ col _ hpc
              exact cD col hpc
            · apply colP_setTable hp
              intro e
              exact absurd e hut
          · cases h

theorem run_colP {p : Col → Prop} {t n : Name} (hcl : ColClosed p n) :
    ∀ {ops : List Op} {st st' : St}, run ops st = some st' → ColP p t n st.db →
      ColP p t n st'.db
  | [], st, st', h, hp => by
      simp [run] at h
      subst h
      exact hp
  | op :: ops, st, st', h, hp => by
      unfold run at h
      split at h
      · cases h
      · rename_i st1 h1
        exact run_colP hcl h (step_colP h1 hcl hp)

theorem run_after : ∀ {ops : List Op} {st st' : St} {op : Op}, run ops st = some st' →
    op ∈ ops → ∃ s1 s2 rest, step op s1 = some s2 ∧ run rest s2 = some st'
  | [], _, _, _, _, hm => by cases hm
  | o :: ops, st, st', op, h, hm => by
      unfold run at h
      split at h
      · cases h
      · rename_i st1 h1
        rcases List.mem_cons.mp hm with e | e
        · subst e
          exact ⟨st, st1, ops, h1, h⟩
        · exact run_after h e

theorem after_widen {t n : Name} {s1 s2 : St} (h : step (Op.widenInteger t n) s1 = some s2) :
    ColP (fun c => c.narrow = false) t n s2.db := by
  simp only [step] at h
  split at h
  · cases h
  · rename_i tb0 htb0
    split at h
    · cases h
    · rename_i col0 hcol0
      split at h
      · cases h
        exact ⟨_, { col0 with narrow := false }, setTable_same _ _ _, by simp [updateCol, hcol0], rfl⟩
      · cases h

theorem after_dropNotNull {t n : Name} {s1 s2 : St}
    (h : step (Op.dropNotNull t n) s1 = some s2) :
    ColP (fun c => c.nullable = true) t n s2.db := by
  simp only [step] at h
  split at h
  · cases h
  · rename_i tb0 htb0
    split at h
    · cases h
    · rename_i col0 hcol0
      split at h
      · cases h
        exact ⟨_, { col0 with nullable := true }, setTable_same _ _ _, by simp [updateCol, hcol0], rfl⟩
      · cases h

theorem after_dropDefault {t n : Name} {s1 s2 : St}
    (h : step (Op.dropDefault t n) s1 = some s2) :
    ColP (fun c => c.hasDefault = false) t n s2.db := by
  simp only [step] at h
  split at h
  · cases h
  · rename_i tb0 htb0
    split at h
    · cases h
    · rename_i col0 hcol0
      split at h
      · cases h
        exact ⟨_, { col0 with hasDefault := false }, setTable_same _ _ _, by simp [updateCol, hcol0], rfl⟩
      · cases h

theorem after_addColumn {t n : Name} {ty : Ty} {s1 s2 : St}
    (h : step (Op.addColumn t n ty) s1 = some s2) :
    ColP (fun c => c.ty = ty ∧ c.narrow = false ∧ c.nullable = true ∧ c.hasDefault = false)
      t n s2.db := by
  simp only [step] at h
  split at h
  · cases h
  · rename_i tb0 htb0
    split at h
    · cases h
      exact ⟨_, addedCol ty, setTable_same _ _ _, by simp [upd], by simp [addedCol]⟩
    · cases h

theorem after_createTable {t : Name} {cols : List (Name × Ty)} {us : List (List Name)}
    {s1 s2 : St} (h : step (Op.createTable t cols us) s1 = some s2) :
    s2.db.tables t = some { cols := colsOfList cols, rows := [], uniques := us }
      ∧ t ∈ s2.created := by
  simp only [step] at h
  split at h
  · cases h
    exact ⟨setTable_same _ _ _, List.mem_cons_self⟩
  · cases h

def AbsentP (t n : Name) (db : Db) : Prop := ∃ tb, db.tables t = some tb ∧ tb.cols n = none

theorem absent_setTable {t n u : Name} {db : Db} {tb' : Table} (h : AbsentP t n db)
    (hu : u = t → ∀ tb, db.tables t = some tb → tb.cols n = none → tb'.cols n = none) :
    AbsentP t n (db.setTable u tb') := by
  obtain ⟨tb, htb, hc⟩ := h
  by_cases hut : u = t
  · subst hut
    exact ⟨tb', setTable_same db u tb', hu rfl tb htb hc⟩
  · exact ⟨tb, by rw [setTable_other db u t tb' (Ne.symm hut)]; exact htb, hc⟩

theorem absent_updateCol {t n c : Name} {db : Db} {tb0 : Table} {f : Col → Col}
    (h : AbsentP t n db) (h0 : db.tables t = some tb0) :
    AbsentP t n (db.setTable t (updateCol tb0 c f)) := by
  apply absent_setTable h
  intro _ tb htb hc
  rw [h0] at htb
  cases htb
  by_cases hnc : n = c
  · subst hnc
    simp [updateCol, hc]
  · simp [updateCol, hnc, hc]

theorem step_absent {t n : Name} {op : Op} {st st' : St} (h : step op st = some st')
    (hp : AbsentP t n st.db) (hop : ∀ ty, op = Op.addColumn t n ty → t ∈ st.created) :
    AbsentP t n st'.db := by
  cases op with
  | createTable u cols uniques =>
      simp only [step] at h
      split at h
      · rename_i hg
        cases h
        apply absent_setTable hp
        intro hut tb htb _
        subst hut
        rw [hg.1] at htb
        cases htb
      · cases h
  | addColumn u c ty =>
      simp only [step] at h
      split at h
      · cases h
      · rename_i tb0 htb0
        split at h
        · rename_i hg
          cases h
          apply absent_setTable hp
          intro hut tb htb hc
          subst hut
          rw [htb0] at htb
          cases htb
          by_cases hnc : n = c
          · subst hnc
            have := hop ty rfl
            have hf := hg.1
            simp [this] at hf
          · simp [upd, hnc, hc]
        · cases h
  | backfill u c e =>
      simp only [step] at h
      split at h
      · cases h
      · rename_i tb0 htb0
        split at h
        · cases h
          apply absent_setTable hp
          intro hut tb htb hc
          subst hut
          rw [htb0] at htb
          cases htb
          exact hc
        · cases h
  | createIndex u cols =>
      simp only [step] at h
      split at h
      · cases h
      · split at h
        · cases h
          exact hp
        · cases h
  | dropInvalidIndex u cols =>
      simp only [step] at h
      split at h
      · cases h
        exact hp
      · cases h
  | dropNotNull u c =>
      simp only [step] at h
      split at h
      · cases h
      · rename_i tb0 htb0
        split at h
        · cases h
        · split at h
          · cases h
            by_cases hut : u = t
            · subst hut
              exact absent_updateCol hp htb0
            · apply absent_setTable hp
              intro e
              exact absurd e hut
          · cases h
  | widenInteger u c =>
      simp only [step] at h
      split at h
      · cases h
      · rename_i tb0 htb0
        split at h
        · cases h
        · split at h
          · cases h
            by_cases hut : u = t
            · subst hut
              exact absent_updateCol hp htb0
            · apply absent_setTable hp
              intro e
              exact absurd e hut
          · cases h
  | dropDefault u c =>
      simp only [step] at h
      split at h
      · cases h
      · rename_i tb0 htb0
        split at h
        · cases h
        · split at h
          · cases h
            by_cases hut : u = t
            · subst hut
              exact absent_updateCol hp htb0
            · apply absent_setTable hp
              intro e
              exact absurd e hut
          · cases h

theorem run_absent {t n : Name} : ∀ {ops : List Op} {st st' : St}, run ops st = some st' →
    AbsentP t n st.db → (∀ ty, Op.addColumn t n ty ∈ ops → t ∈ st.created) →
    AbsentP t n st'.db
  | [], st, st', h, hp, _ => by
      simp [run] at h
      subst h
      exact hp
  | op :: ops, st, st', h, hp, hops => by
      unfold run at h
      split at h
      · cases h
      · rename_i st1 h1
        refine run_absent h (step_absent h1 hp (fun ty e => hops ty (by rw [e]; exact List.mem_cons_self))) ?_
        intro ty hm
        exact (step_created h1).1 t (hops ty (List.mem_cons_of_mem _ hm))

def KeyValid (t : Name) (cols : List Name) (db : Db) : Prop :=
  ∀ ix, ix ∈ db.indexes → ix.table = t → ix.cols = cols → ix.valid = true

def KeyPresent (t : Name) (cols : List Name) (db : Db) : Prop :=
  ∃ ix, ix ∈ db.indexes ∧ ix.table = t ∧ ix.cols = cols ∧ ix.valid = true

theorem step_indexes {op : Op} {st st' : St} (h : step op st = some st') :
    st'.db.indexes = st.db.indexes
    ∨ (∃ u cs, op = Op.createIndex u cs
        ∧ st.db.indexes.any (fun ix => ix.table == u && ix.cols == cs) = false
        ∧ st'.db.indexes = ⟨u, cs, true⟩ :: st.db.indexes)
    ∨ (∃ u cs, op = Op.dropInvalidIndex u cs
        ∧ st.db.indexes.any (fun ix => ix.table == u && ix.cols == cs && ix.valid == false) = true
        ∧ st'.db.indexes = st.db.indexes.filter (fun ix => !(ix.table == u && ix.cols == cs))) := by
  cases op with
  | createTable u cols uniques =>
      simp only [step] at h
      split at h
      · cases h
        exact Or.inl rfl
      · cases h
  | addColumn u c ty =>
      simp only [step] at h
      split at h
      · cases h
      · split at h
        · cases h
          exact Or.inl rfl
        · cases h
  | backfill u c e =>
      simp only [step] at h
      split at h
      · cases h
      · split at h
        · cases h
          exact Or.inl rfl
        · cases h
  | createIndex u cols =>
      simp only [step] at h
      split at h
      · cases h
      · split at h
        · rename_i hg
          cases h
          exact Or.inr (Or.inl ⟨u, cols, rfl, hg.2, rfl⟩)
        · cases h
  | dropInvalidIndex u cols =>
      simp only [step] at h
      split at h
      · rename_i hg
        cases h
        exact Or.inr (Or.inr ⟨u, cols, rfl, hg, rfl⟩)
      · cases h
  | dropNotNull u c =>
      simp only [step] at h
      split at h
      · cases h
      · split at h
        · cases h
        · split at h
          · cases h
            exact Or.inl rfl
          · cases h
  | widenInteger u c =>
      simp only [step] at h
      split at h
      · cases h
      · split at h
        · cases h
        · split at h
          · cases h
            exact Or.inl rfl
          · cases h
  | dropDefault u c =>
      simp only [step] at h
      split at h
      · cases h
      · split at h
        · cases h
        · split at h
          · cases h
            exact Or.inl rfl
          · cases h

theorem step_keyValid {t : Name} {cols : List Name} {op : Op} {st st' : St}
    (h : step op st = some st') (hv : KeyValid t cols st.db) : KeyValid t cols st'.db := by
  rcases step_indexes h with e | ⟨u, cs, _, _, e⟩ | ⟨u, cs, _, _, e⟩
  · intro ix hix
    rw [e] at hix
    exact hv ix hix
  · intro ix hix
    rw [e] at hix
    rcases List.mem_cons.mp hix with hx | hx
    · subst hx
      intro _ _
      rfl
    · exact hv ix hx
  · intro ix hix
    rw [e] at hix
    exact hv ix (List.mem_filter.mp hix).1

theorem step_keyBoth {t : Name} {cols : List Name} {op : Op} {st st' : St}
    (h : step op st = some st') (hv : KeyValid t cols st.db) (hp : KeyPresent t cols st.db) :
    KeyPresent t cols st'.db := by
  obtain ⟨ix, hix, ht, hc, hvalid⟩ := hp
  rcases step_indexes h with e | ⟨u, cs, _, _, e⟩ | ⟨u, cs, _, hany, e⟩
  · exact ⟨ix, by rw [e]; exact hix, ht, hc, hvalid⟩
  · exact ⟨ix, by rw [e]; exact List.mem_cons_of_mem _ hix, ht, hc, hvalid⟩
  · refine ⟨ix, ?_, ht, hc, hvalid⟩
    rw [e, List.mem_filter]
    refine ⟨hix, ?_⟩
    by_cases hk : t = u ∧ cols = cs
    · exfalso
      obtain ⟨rfl, rfl⟩ := hk
      obtain ⟨iy, hiy, hy⟩ := List.any_eq_true.mp hany
      simp only [Bool.and_eq_true, beq_iff_eq] at hy
      have := hv iy hiy hy.1.1 hy.1.2
      rw [this] at hy
      cases hy.2
    · have : ¬ (ix.table = u ∧ ix.cols = cs) := by
        rw [ht, hc]
        exact hk
      simp only [Bool.not_eq_true', Bool.and_eq_false_iff, beq_eq_false_iff_ne, ne_eq]
      by_cases ha : ix.table = u
      · exact Or.inr (fun hb => this ⟨ha, hb⟩)
      · exact Or.inl ha

theorem run_keyValid {t : Name} {cols : List Name} : ∀ {ops : List Op} {st st' : St},
    run ops st = some st' → KeyValid t cols st.db → KeyValid t cols st'.db
  | [], st, st', h, hv => by
      simp [run] at h
      subst h
      exact hv
  | op :: ops, st, st', h, hv => by
      unfold run at h
      split at h
      · cases h
      · rename_i st1 h1
        exact run_keyValid h (step_keyValid h1 hv)

theorem run_keyBoth {t : Name} {cols : List Name} : ∀ {ops : List Op} {st st' : St},
    run ops st = some st' → KeyValid t cols st.db → KeyPresent t cols st.db →
      KeyPresent t cols st'.db
  | [], st, st', h, _, hp => by
      simp [run] at h
      subst h
      exact hp
  | op :: ops, st, st', h, hv, hp => by
      unfold run at h
      split at h
      · cases h
      · rename_i st1 h1
        exact run_keyBoth h (step_keyValid h1 hv) (step_keyBoth h1 hv hp)

theorem after_createIndex {t : Name} {cols : List Name} {s1 s2 : St}
    (h : step (Op.createIndex t cols) s1 = some s2) :
    KeyValid t cols s2.db ∧ KeyPresent t cols s2.db := by
  rcases step_indexes h with e | ⟨u, cs, hop, hany, e⟩ | ⟨u, cs, hop, _, _⟩
  · simp only [step] at h
    split at h
    · cases h
    · split at h
      · rename_i hg
        cases h
        simp at e
      · cases h
  · simp only [Op.createIndex.injEq] at hop
    obtain ⟨rfl, rfl⟩ := hop
    refine ⟨?_, ⟨⟨t, cols, true⟩, by rw [e]; exact List.mem_cons_self, rfl, rfl, rfl⟩⟩
    intro ix hix ht hc
    rw [e] at hix
    rcases List.mem_cons.mp hix with hx | hx
    · subst hx
      rfl
    · exfalso
      have : (s1.db.indexes.any (fun ix => ix.table == t && ix.cols == cols)) = true :=
        List.any_eq_true.mpr ⟨ix, hx, by simp [ht, hc]⟩
      rw [hany] at this
      cases this
  · cases hop

theorem after_dropInvalid {t : Name} {cols : List Name} {s1 s2 : St}
    (h : step (Op.dropInvalidIndex t cols) s1 = some s2) : KeyValid t cols s2.db := by
  simp only [step] at h
  split at h
  · cases h
    intro ix hix ht hc
    simp [ht, hc] at hix
  · cases h

theorem collect_fwd {α β : Type} {f : α → Option (List β)} :
    ∀ {l : List α} {ys : List β}, collect l f = some ys → ∀ a, a ∈ l →
      ∃ xs, f a = some xs ∧ ∀ x, x ∈ xs → x ∈ ys
  | [], _, _, a, ha => by cases ha
  | b :: bs, ys, h, a, ha => by
      unfold collect at h
      split at h
      · cases h
      · rename_i xs hb
        split at h
        · cases h
        · rename_i zs hz
          cases h
          rcases List.mem_cons.mp ha with e | e
          · subst e
            exact ⟨xs, hb, fun x hx => List.mem_append_left _ hx⟩
          · obtain ⟨ws, hw, hsub⟩ := collect_fwd hz a e
            exact ⟨ws, hw, fun x hx => List.mem_append_right _ (hsub x hx)⟩

theorem collect_bwd {α β : Type} {f : α → Option (List β)} :
    ∀ {l : List α} {ys : List β}, collect l f = some ys → ∀ x, x ∈ ys →
      ∃ a, a ∈ l ∧ ∃ xs, f a = some xs ∧ x ∈ xs
  | [], ys, h, x, hx => by
      simp [collect] at h
      subst h
      cases hx
  | b :: bs, ys, h, x, hx => by
      unfold collect at h
      split at h
      · cases h
      · rename_i xs hb
        split at h
        · cases h
        · rename_i zs hz
          cases h
          rcases List.mem_append.mp hx with e | e
          · exact ⟨b, List.mem_cons_self, xs, hb, e⟩
          · obtain ⟨a, ha, ws, hw, hm⟩ := collect_bwd hz x e
            exact ⟨a, List.mem_cons_of_mem _ ha, ws, hw, hm⟩

theorem planAll_split {N : Nat} {decl : Declared} {db : Db} {ops : List Op}
    (hp : planAll N decl db = some ops) :
    ∃ tops, planTables N decl db = some tops ∧ ops = tops ++ planIndexes decl db := by
  unfold planAll at hp
  split at hp
  · cases hp
  · rename_i tops ht
    cases hp
    exact ⟨tops, ht, rfl⟩

theorem planTable_sub {N : Nat} {decl : Declared} {db : Db} {ops : List Op}
    (hp : planAll N decl db = some ops) {d : DTable} (hd : d ∈ decl) :
    ∃ xs, planTable N d db = some xs ∧ ∀ o, o ∈ xs → o ∈ ops := by
  obtain ⟨tops, ht, rfl⟩ := planAll_split hp
  obtain ⟨xs, hx, hsub⟩ := collect_fwd ht d hd
  exact ⟨xs, hx, fun o ho => List.mem_append_left _ (hsub o ho)⟩

theorem planIndexes_sub {N : Nat} {decl : Declared} {db : Db} {ops : List Op}
    (hp : planAll N decl db = some ops) {o : Op} (ho : o ∈ planIndexes decl db) : o ∈ ops := by
  obtain ⟨tops, _, rfl⟩ := planAll_split hp
  exact List.mem_append_right _ ho

theorem planTable_new {N : Nat} {d : DTable} {db : Db} (h : db.tables d.name = none) :
    planTable N d db = some [Op.createTable d.name (createCols d N) d.uniques] := by
  simp [planTable, h]

theorem planTable_existing {N : Nat} {d : DTable} {db : Db} {tb : Table} {xs : List Op}
    (h : db.tables d.name = some tb) (hp : planTable N d db = some xs) :
    uniqueDrift d tb = false ∧ ∀ n, n < N →
      (∃ rs, colRepair d tb n = some rs ∧ ∀ o, o ∈ rs → o ∈ xs)
      ∧ (∀ o, o ∈ colDefaultDrop d tb n → o ∈ xs)
      ∧ (∀ o, o ∈ retiredAdd d tb n → o ∈ xs)
      ∧ (∀ o, o ∈ declAdd d tb n → o ∈ xs) := by
  unfold planTable at hp
  rw [h] at hp
  simp only at hp
  split at hp
  · cases hp
  · rename_i hu
    split at hp
    · cases hp
    · rename_i repairs hrep
      cases hp
      refine ⟨by simpa using hu, ?_⟩
      intro n hn
      have hnr : n ∈ List.range N := List.mem_range.mpr hn
      obtain ⟨rs, hrs, hsub⟩ := collect_fwd hrep n hnr
      refine ⟨⟨rs, hrs, fun o ho => by simp [hsub o ho]⟩, ?_, ?_, ?_⟩
      · intro o ho
        simp only [List.mem_append, List.mem_flatMap]
        exact Or.inl (Or.inl (Or.inl (Or.inr ⟨n, hnr, ho⟩)))
      · intro o ho
        simp only [List.mem_append, List.mem_flatMap]
        exact Or.inl (Or.inl (Or.inr ⟨n, hnr, ho⟩))
      · intro o ho
        simp only [List.mem_append, List.mem_flatMap]
        exact Or.inl (Or.inr ⟨n, hnr, ho⟩)

theorem planTable_addColumn {N : Nat} {d : DTable} {db : Db} {xs : List Op} {t n : Name}
    {ty : Ty} (hp : planTable N d db = some xs) (hm : Op.addColumn t n ty ∈ xs) :
    t = d.name ∧ (d.desiredTy n = some ty ∨ d.retired n = some ty) := by
  unfold planTable at hp
  split at hp
  · cases hp
    simp at hm
  · rename_i tb _
    split at hp
    · cases hp
    · split at hp
      · cases hp
      · rename_i repairs hrep
        cases hp
        simp only [List.mem_append, List.mem_flatMap] at hm
        rcases hm with (((hm | ⟨m, _, hm⟩) | ⟨m, _, hm⟩) | ⟨m, _, hm⟩) | ⟨m, _, hm⟩
        · exfalso
          obtain ⟨m, _, rs, hrs, hmem⟩ := collect_bwd hrep _ hm
          unfold colRepair at hrs
          split at hrs
          · split at hrs
            · cases hrs
            · cases hrs
              cases hmem
          · split at hrs
            · split at hrs
              · cases hrs
              · split at hrs
                · cases hrs
                · cases hrs
                  simp [widenIf] at hmem
            · split at hrs
              · split at hrs
                · cases hrs
                · cases hrs
                  simp [widenIf] at hmem
              · cases hrs
        · exfalso
          unfold colDefaultDrop at hm
          split at hm
          · split at hm <;> simp at hm
          · cases hm
        · unfold retiredAdd at hm
          split at hm
          · rename_i ty' _ hr _
            simp at hm
            obtain ⟨rfl, rfl, rfl⟩ := hm
            exact ⟨rfl, Or.inr hr⟩
          · cases hm
        · unfold declAdd at hm
          split at hm
          · rename_i ty' _ hd _
            simp at hm
            obtain ⟨rfl, rfl, rfl⟩ := hm
            exact ⟨rfl, Or.inl hd⟩
          · cases hm
        · exfalso
          unfold declBackfill at hm
          split at hm <;> simp at hm

theorem planIndexes_no_addColumn {decl : Declared} {db : Db} {t n : Name} {ty : Ty} :
    Op.addColumn t n ty ∉ planIndexes decl db := by
  intro hm
  unfold planIndexes at hm
  simp only [List.mem_append, List.mem_map, List.mem_flatMap, List.mem_filterMap] at hm
  rcases hm with ⟨_, _, he⟩ | ⟨_, _, _, _, he⟩
  · cases he
  · split at he
    · cases he
    · simp at he

def Want (d : DTable) (n : Name) (ty : Ty) : Prop :=
  d.desiredTy n = some ty ∨ (d.desiredTy n = none ∧ d.retired n = some ty)

def Good (n : Name) (ty : Ty) (c : Col) : Prop :=
  c.ty = ty ∧ c.narrow = false ∧ (n = idName → c.nullable = false)
    ∧ (n ≠ idName → c.nullable = true) ∧ (isDefaultName n = true → c.hasDefault = false)

theorem colP_mono {p q : Col → Prop} {t n : Name} {db : Db} (h : ColP p t n db)
    (hq : ∀ c, p c → q c) : ColP q t n db := by
  obtain ⟨tb, col, htb, hc, hp⟩ := h
  exact ⟨tb, col, htb, hc, hq col hp⟩

theorem colP_and {p q : Col → Prop} {t n : Name} {db : Db} (hp : ColP p t n db)
    (hq : ColP q t n db) : ColP (fun c => p c ∧ q c) t n db := by
  obtain ⟨tb, col, htb, hc, hpc⟩ := hp
  obtain ⟨tb', col', htb', hc', hqc⟩ := hq
  rw [htb] at htb'
  cases htb'
  rw [hc] at hc'
  cases hc'
  exact ⟨tb, col, htb, hc, hpc, hqc⟩

theorem closed_ty (n : Name) (ty : Ty) : ColClosed (fun c => c.ty = ty) n :=
  ⟨fun _ h _ => h, fun _ h => h, fun _ h => h⟩

theorem closed_narrow (n : Name) : ColClosed (fun c => c.narrow = false) n :=
  ⟨fun _ h _ => h, fun _ _ => rfl, fun _ h => h⟩

theorem closed_idNull (n : Name) : ColClosed (fun c => n = idName → c.nullable = false) n :=
  ⟨fun _ _ hn e => absurd e hn, fun _ h => h, fun _ h => h⟩

theorem closed_nonIdNull (n : Name) : ColClosed (fun c => n ≠ idName → c.nullable = true) n :=
  ⟨fun _ _ _ _ => rfl, fun _ h => h, fun _ h => h⟩

theorem closed_default (n : Name) :
    ColClosed (fun c => isDefaultName n = true → c.hasDefault = false) n :=
  ⟨fun _ h _ => h, fun _ h => h, fun _ _ _ => rfl⟩

theorem closed_good (n : Name) (ty : Ty) : ColClosed (Good n ty) n := by
  refine ⟨?_, ?_, ?_⟩
  · intro x ⟨a, b, c, _, e⟩ hn
    exact ⟨a, b, fun h => absurd h hn, fun _ => rfl, e⟩
  · intro x ⟨a, _, c, d, e⟩
    exact ⟨a, rfl, c, d, e⟩
  · intro x ⟨a, b, c, d, _⟩
    exact ⟨a, b, c, d, fun _ => rfl⟩

theorem establish {p : Col → Prop} {t n : Name} {ops : List Op} {db : Db} {st : St}
    (hcl : ColClosed p n) (hr : run ops (St.initial db) = some st)
    (h : ColP p t n db ∨ ∃ op, op ∈ ops ∧ ∀ s1 s2, step op s1 = some s2 → ColP p t n s2.db) :
    ColP p t n st.db := by
  rcases h with h | ⟨op, hop, hafter⟩
  · exact run_colP hcl hr h
  · obtain ⟨s1, s2, rest, h1, h2⟩ := run_after hr hop
    exact run_colP hcl h2 (hafter s1 s2 h1)

theorem colRepair_some {d : DTable} {tb : Table} {n : Name} {col : Col} {ty : Ty}
    {rs : List Op} (hc : tb.cols n = some col) (hw : Want d n ty)
    (h : colRepair d tb n = some rs) :
    col.ty = ty ∧ ¬ (n = idName ∧ col.nullable = true)
      ∧ rs = widenIf d.name n col
        ++ (if n ≠ idName ∧ col.nullable = false then [Op.dropNotNull d.name n] else []) := by
  unfold colRepair at h
  rw [hc] at h
  simp only at h
  rcases hw with hd | ⟨hd, hr⟩
  · rw [hd] at h
    simp only at h
    split at h
    · cases h
    · rename_i hty
      split at h
      · cases h
      · rename_i hid
        cases h
        exact ⟨by simpa using hty, hid, rfl⟩
  · rw [hd] at h
    simp only at h
    rw [hr] at h
    simp only at h
    split at h
    · cases h
    · rename_i hty
      cases h
      refine ⟨by simpa using hty, ?_, rfl⟩
      intro ⟨hn, _⟩
      have : d.retired idName = none := by
        cases hm : d.retired idName with
        | none => rfl
        | some _ =>
            exfalso
            have : d.desiredTy idName = some Ty.text := by
              unfold DTable.desiredTy managedTy
              simp
            subst hn
            rw [this] at hd
            cases hd
      subst hn
      rw [this] at hr
      cases hr

theorem nodup_map_inj {α β : Type} {f : α → β} :
    ∀ {l : List α}, (l.map f).Nodup → ∀ {x y : α}, x ∈ l → y ∈ l → f x = f y → x = y
  | [], _, _, _, hx, _, _ => by cases hx
  | a :: as, h, x, y, hx, hy, he => by
      rw [List.map_cons, List.nodup_cons] at h
      obtain ⟨hna, hnd⟩ := h
      rcases List.mem_cons.mp hx with ex | ex <;> rcases List.mem_cons.mp hy with ey | ey
      · rw [ex, ey]
      · subst ex
        exact absurd (List.mem_map.mpr ⟨y, ey, he.symm⟩) hna
      · subst ey
        exact absurd (List.mem_map.mpr ⟨x, ex, he⟩) hna
      · exact nodup_map_inj hnd ex ey he

theorem find?_unique {α : Type} {p : α → Bool} {l : List α} {x : α} (hx : x ∈ l)
    (hp : p x = true) (hu : ∀ y, y ∈ l → p y = true → y = x) : l.find? p = some x := by
  cases h : l.find? p with
  | none =>
      exact absurd hp (List.find?_eq_none.mp h x hx)
  | some y =>
      rw [hu y (List.mem_of_find?_eq_some h) (List.find?_some h)]

theorem want_unique {d : DTable} {n : Name} {a b : Ty} (ha : Want d n a) (hb : Want d n b) :
    a = b := by
  rcases ha with ha | ⟨ha0, ha⟩ <;> rcases hb with hb | ⟨hb0, hb⟩
  · rw [ha] at hb
    cases hb
    rfl
  · rw [ha] at hb0
    cases hb0
  · rw [ha0] at hb
    cases hb
  · rw [ha] at hb
    cases hb
    rfl

theorem mem_createCols {d : DTable} {N : Nat} {x : Name × Ty} (h : x ∈ createCols d N) :
    x.1 < N ∧ Want d x.1 x.2 := by
  unfold createCols at h
  obtain ⟨k, hk, hf⟩ := List.mem_filterMap.mp h
  have hkN := List.mem_range.mp hk
  split at hf
  · rename_i ty hd
    cases hf
    exact ⟨hkN, Or.inl hd⟩
  · rename_i hd
    cases hr : d.retired k with
    | none =>
        rw [hr] at hf
        cases hf
    | some ty =>
        rw [hr] at hf
        cases hf
        exact ⟨hkN, Or.inr ⟨hd, hr⟩⟩

theorem want_mem_createCols {d : DTable} {N : Nat} {n : Name} {ty : Ty} (hn : n < N)
    (hw : Want d n ty) : (n, ty) ∈ createCols d N := by
  unfold createCols
  apply List.mem_filterMap.mpr
  refine ⟨n, List.mem_range.mpr hn, ?_⟩
  rcases hw with hd | ⟨hd, hr⟩
  · simp [hd]
  · simp [hd, hr]

theorem colsOfList_want {d : DTable} {N : Nat} {n : Name} {ty : Ty} (hn : n < N)
    (hw : Want d n ty) : colsOfList (createCols d N) n = some (newCol ty n) := by
  unfold colsOfList
  rw [find?_unique (want_mem_createCols hn hw) (by simp)]
  · rfl
  · intro y hy hpy
    have hyn : y.1 = n := by simpa using hpy
    obtain ⟨_, hwy⟩ := mem_createCols hy
    rw [hyn] at hwy
    have := want_unique hwy hw
    cases y
    simp_all

theorem colsOfList_none {d : DTable} {N : Nat} {n : Name} (hd : d.desiredTy n = none)
    (hr : d.retired n = none) : colsOfList (createCols d N) n = none := by
  unfold colsOfList
  have : (createCols d N).find? (fun p => p.1 == n) = none := by
    apply List.find?_eq_none.mpr
    intro y hy hpy
    have hyn : y.1 = n := by simpa using hpy
    obtain ⟨_, hwy⟩ := mem_createCols hy
    rw [hyn] at hwy
    rcases hwy with h | ⟨_, h⟩
    · rw [hd] at h
      cases h
    · rw [hr] at h
      cases h
  rw [this]
  rfl

theorem good_newCol (n : Name) (ty : Ty) : Good n ty (newCol ty n) := by
  refine ⟨rfl, rfl, ?_, ?_, fun _ => rfl⟩
  · intro e
    simp [newCol, e]
  · intro e
    simp [newCol, e]

theorem default_desired {d : DTable} {n : Name} (h : isDefaultName n = true) :
    n < 4 ∧ ∃ ty, d.desiredTy n = some ty := by
  unfold isDefaultName idName createdAtName updatedAtName at h
  simp only [Bool.or_eq_true, beq_iff_eq] at h
  have hlt : n < 4 := by
    rcases h with (h | h) | h <;> subst h <;> decide
  refine ⟨hlt, ?_⟩
  unfold DTable.desiredTy managedTy idName createdAtName updatedAtName deletedAtName
  rcases h with (h | h) | h <;> subst h <;> simp

theorem tableSatisfies_of {N : Nat} {d : DTable} {tb : Table} (h4 : 4 ≤ N)
    (hgood : ∀ n ty, n < N → Want d n ty → ∃ col, tb.cols n = some col ∧ Good n ty col)
    (habs : ∀ n, d.desiredTy n = none → d.retired n = none → tb.cols n = none)
    (huni : ∀ u, u ∈ d.uniques → u ∈ tb.uniques) : TableSatisfies N d tb := by
  refine ⟨?_, ?_, habs, ?_, huni⟩
  · intro n hn ty hd
    obtain ⟨col, hc, a, b, c, e, _⟩ := hgood n ty hn (Or.inl hd)
    exact ⟨col, hc, a, b, c, e⟩
  · intro n hn hd ty hr
    obtain ⟨col, hc, a, b, _, e, _⟩ := hgood n ty hn (Or.inr ⟨hd, hr⟩)
    have hn0 : n ≠ idName := by
      intro e0
      subst e0
      unfold DTable.desiredTy managedTy at hd
      simp at hd
    exact ⟨col, hc, a, b, e hn0⟩
  · intro n col hdn hc
    obtain ⟨hlt, ty, hd⟩ := default_desired (d := d) hdn
    obtain ⟨col', hc', _, _, _, _, hdef⟩ := hgood n ty (Nat.lt_of_lt_of_le hlt h4) (Or.inl hd)
    rw [hc] at hc'
    cases hc'
    exact hdef hdn

theorem colP_at {p : Col → Prop} {t n : Name} {db : Db} {tb : Table} (h : ColP p t n db)
    (htb : db.tables t = some tb) : ∃ col, tb.cols n = some col ∧ p col := by
  obtain ⟨tb', col, htb', hc, hp⟩ := h
  rw [htb] at htb'
  cases htb'
  exact ⟨col, hc, hp⟩

theorem absent_at {t n : Name} {db : Db} {tb : Table} (h : AbsentP t n db)
    (htb : db.tables t = some tb) : tb.cols n = none := by
  obtain ⟨tb', htb', hc⟩ := h
  rw [htb] at htb'
  cases htb'
  exact hc

structure WFDb (N : Nat) (decl : Declared) (db : Db) : Prop where
  colsBounded : ∀ d, d ∈ decl → ∀ tb, db.tables d.name = some tb → ∀ n, N ≤ n → tb.cols n = none
  narrowInt : ∀ d, d ∈ decl → ∀ tb, db.tables d.name = some tb → ∀ n col, tb.cols n = some col →
    col.narrow = true → col.ty = Ty.integer
  indexKeys : ∀ ix, ix ∈ db.indexes → ∀ iy, iy ∈ db.indexes → ix.table = iy.table →
    ix.cols = iy.cols → ix.valid = iy.valid

theorem existing_good {N : Nat} {decl : Declared} {db : Db} {ops : List Op} {st : St}
    (hdb : WFDb N decl db) (hp : planAll N decl db = some ops)
    (hr : run ops (St.initial db) = some st) {d : DTable} (hd : d ∈ decl) {tb : Table}
    (htb : db.tables d.name = some tb) {n : Name} {ty : Ty} (hn : n < N) (hw : Want d n ty) :
    ColP (Good n ty) d.name n st.db := by
  obtain ⟨xs, hxs, hsub⟩ := planTable_sub hp hd
  obtain ⟨_, hall⟩ := planTable_existing htb hxs
  obtain ⟨⟨rs, hrs, hrsub⟩, hdef, hret, hdecl⟩ := hall n hn
  cases hc : tb.cols n with
  | none =>
      have hadd : Op.addColumn d.name n ty ∈ ops := by
        rcases hw with hd' | ⟨_, hr'⟩
        · exact hsub _ (hdecl _ (by unfold declAdd; rw [hd', hc]; simp))
        · exact hsub _ (hret _ (by unfold retiredAdd; rw [hr', hc]; simp))
      have hn0 : n ≠ idName := by
        intro e
        subst e
        unfold colRepair at hrs
        rw [hc] at hrs
        simp at hrs
      apply establish (closed_good n ty) hr
      refine Or.inr ⟨_, hadd, fun _ _ h12 => colP_mono (after_addColumn h12) ?_⟩
      intro c ⟨a, b, c', d'⟩
      exact ⟨a, b, fun e => absurd e hn0, fun _ => c', fun _ => d'⟩
  | some col =>
      obtain ⟨hty, hnid, hrs_eq⟩ := colRepair_some hc hw hrs
      have p1 := establish (closed_ty n ty) hr (Or.inl ⟨tb, col, htb, hc, hty⟩)
      have p2 := establish (closed_narrow n) hr (t := d.name) (by
        by_cases hwid : col.ty = Ty.integer ∧ col.narrow = true
        · refine Or.inr ⟨Op.widenInteger d.name n, hsub _ (hrsub _ ?_),
            fun _ _ h12 => after_widen h12⟩
          rw [hrs_eq]
          simp [widenIf, hwid]
        · refine Or.inl ⟨tb, col, htb, hc, ?_⟩
          cases hnr : col.narrow
          · exact hnr
          · exact absurd ⟨hdb.narrowInt d hd tb htb n col hc hnr, hnr⟩ hwid)
      have p3 := establish (closed_idNull n) hr (t := d.name) (by
        refine Or.inl ⟨tb, col, htb, hc, ?_⟩
        intro e
        cases hnl : col.nullable
        · rfl
        · exact absurd ⟨e, hnl⟩ hnid)
      have p4 := establish (closed_nonIdNull n) hr (t := d.name) (by
        by_cases hn0 : n = idName
        · exact Or.inl ⟨tb, col, htb, hc, fun e => absurd hn0 e⟩
        · cases hnl : col.nullable
          · refine Or.inr ⟨Op.dropNotNull d.name n, hsub _ (hrsub _ ?_), fun _ _ h12 =>
              colP_mono (after_dropNotNull h12) (fun _ h _ => h)⟩
            rw [hrs_eq]
            simp [hn0, hnl]
          · exact Or.inl ⟨tb, col, htb, hc, fun _ => hnl⟩)
      have p5 := establish (closed_default n) hr (t := d.name) (by
        by_cases hdn : isDefaultName n = true ∧ col.hasDefault = true
        · refine Or.inr ⟨Op.dropDefault d.name n, hsub _ (hdef _ ?_), fun _ _ h12 =>
            colP_mono (after_dropDefault h12) (fun _ h _ => h)⟩
          unfold colDefaultDrop
          rw [hc]
          simp [hdn]
        · refine Or.inl ⟨tb, col, htb, hc, ?_⟩
          intro e
          cases hdf : col.hasDefault
          · rfl
          · exact absurd ⟨e, hdf⟩ hdn)
      exact colP_mono (colP_and p1 (colP_and p2 (colP_and p3 (colP_and p4 p5))))
        (fun _ h => h)

theorem addColumn_source {N : Nat} {decl : Declared} {db : Db} {ops : List Op}
    (hnames : (decl.map DTable.name).Nodup) (hp : planAll N decl db = some ops)
    {d : DTable} (hd : d ∈ decl) {n : Name} {ty : Ty} (hm : Op.addColumn d.name n ty ∈ ops) :
    d.desiredTy n = some ty ∨ d.retired n = some ty := by
  obtain ⟨tops, ht, rfl⟩ := planAll_split hp
  rcases List.mem_append.mp hm with hm | hm
  · obtain ⟨d', hd', xs, hxs, hmx⟩ := collect_bwd ht _ hm
    obtain ⟨hname, hw⟩ := planTable_addColumn hxs hmx
    have := nodup_map_inj hnames hd hd' hname
    subst this
    exact hw
  · exact absurd hm planIndexes_no_addColumn

theorem existing_satisfies {N : Nat} {decl : Declared} {db : Db} {ops : List Op} {st : St}
    (wf : WFDecl N decl) (hnames : (decl.map DTable.name).Nodup) (hdb : WFDb N decl db)
    (hp : planAll N decl db = some ops) (hr : run ops (St.initial db) = some st)
    {d : DTable} (hd : d ∈ decl) {tb : Table} (htb : db.tables d.name = some tb) :
    ∃ tb', st.db.tables d.name = some tb' ∧ TableSatisfies N d tb' := by
  obtain ⟨xs, hxs, _⟩ := planTable_sub hp hd
  obtain ⟨hu, _⟩ := planTable_existing htb hxs
  obtain ⟨tb', htb', _, _, _, huni⟩ := run_refines hr d.name tb htb
  refine ⟨tb', htb', tableSatisfies_of wf.1 ?_ ?_ ?_⟩
  · intro n ty hn hw
    exact colP_at (existing_good hdb hp hr hd htb hn hw) htb'
  · intro n hdn hrn
    have hinit : tb.cols n = none := by
      by_cases hnN : n < N
      · cases hc : tb.cols n with
        | none => rfl
        | some _ =>
            have := plan_rejects_unknown_column htb hnN hc hdn hrn
            rw [hxs] at this
            cases this
      · exact hdb.colsBounded d hd tb htb n (Nat.le_of_not_lt hnN)
    refine absent_at (run_absent hr ⟨tb, htb, hinit⟩ ?_) htb'
    intro ty hm
    exfalso
    rcases addColumn_source hnames hp hd hm with h | h
    · rw [hdn] at h
      cases h
    · rw [hrn] at h
      cases h
  · intro u hmem
    rw [← huni]
    simp only [uniqueDrift, List.any_eq_false] at hu
    simpa using hu u hmem

theorem created_satisfies {N : Nat} {decl : Declared} {db : Db} {ops : List Op} {st : St}
    (wf : WFDecl N decl) (hp : planAll N decl db = some ops)
    (hr : run ops (St.initial db) = some st) {d : DTable} (hd : d ∈ decl)
    (hnone : db.tables d.name = none) :
    ∃ tb', st.db.tables d.name = some tb' ∧ TableSatisfies N d tb' := by
  obtain ⟨xs, hxs, hsub⟩ := planTable_sub hp hd
  rw [planTable_new hnone] at hxs
  cases hxs
  obtain ⟨_, s2, rest, h12, hrest⟩ := run_after hr (hsub _ List.mem_cons_self)
  obtain ⟨htb2, hcr⟩ := after_createTable h12
  obtain ⟨tb', htb', _, _, _, huni⟩ := run_refines hrest d.name _ htb2
  refine ⟨tb', htb', tableSatisfies_of wf.1 ?_ ?_ ?_⟩
  · intro n ty hn hw
    refine colP_at (run_colP (closed_good n ty) hrest ⟨_, newCol ty n, htb2, ?_, good_newCol n ty⟩) htb'
    exact colsOfList_want hn hw
  · intro n hdn hrn
    exact absent_at (run_absent hrest ⟨_, htb2, colsOfList_none hdn hrn⟩ (fun _ _ => hcr)) htb'
  · intro u hmem
    rw [← huni]
    exact hmem

theorem indexes_satisfied {N : Nat} {decl : Declared} {db : Db} {ops : List Op} {st : St}
    (hdb : WFDb N decl db) (hp : planAll N decl db = some ops)
    (hr : run ops (St.initial db) = some st) : IndexesSatisfied decl st.db := by
  refine ⟨?_, ?_⟩
  · intro ix hix hdecl
    have hkv : KeyValid ix.table ix.cols st.db := by
      by_cases hex : ∃ iy, iy ∈ db.indexes ∧ iy.table = ix.table ∧ iy.cols = ix.cols
          ∧ iy.valid = false
      · obtain ⟨iy, hiy, ht, hc, hv⟩ := hex
        have hmem : Op.dropInvalidIndex ix.table ix.cols ∈ planIndexes decl db := by
          unfold planIndexes
          apply List.mem_append_left
          apply List.mem_map.mpr
          refine ⟨iy, List.mem_filter.mpr ⟨hiy, ?_⟩, by rw [ht, hc]⟩
          rw [ht, hv]
          simpa using hdecl
        obtain ⟨_, s2, _, h12, hrest⟩ := run_after hr (planIndexes_sub hp hmem)
        exact run_keyValid hrest (after_dropInvalid h12)
      · apply run_keyValid hr
        intro iy hiy ht hc
        cases hvy : iy.valid
        · exact absurd ⟨iy, hiy, ht, hc, hvy⟩ hex
        · rfl
    exact hkv ix hix rfl rfl
  · intro d hd cols hcols
    by_cases hpres : indexPresent db d.name cols = true
    · obtain ⟨ix, hix, hk⟩ := List.any_eq_true.mp hpres
      simp only [Bool.and_eq_true, beq_iff_eq] at hk
      obtain ⟨⟨ht, hc⟩, hv⟩ := hk
      apply run_keyBoth hr
      · intro iy hiy hty hcy
        rw [hdb.indexKeys iy hiy ix hix (hty.trans ht.symm) (hcy.trans hc.symm)]
        exact hv
      · exact ⟨ix, hix, ht, hc, hv⟩
    · have hmem : Op.createIndex d.name cols ∈ planIndexes decl db := by
        unfold planIndexes
        apply List.mem_append_right
        apply List.mem_flatMap.mpr
        refine ⟨d, hd, List.mem_filterMap.mpr ⟨cols, hcols, ?_⟩⟩
        simp [hpres]
      obtain ⟨_, s2, _, h12, hrest⟩ := run_after hr (planIndexes_sub hp hmem)
      obtain ⟨hv, hpr⟩ := after_createIndex h12
      exact run_keyBoth hrest hv hpr

theorem planAll_converges {N : Nat} {decl : Declared} {db : Db} {ops : List Op} {st : St}
    (wf : WFDecl N decl) (hnames : (decl.map DTable.name).Nodup) (hdb : WFDb N decl db)
    (hp : planAll N decl db = some ops) (hr : run ops (St.initial db) = some st) :
    Satisfies N decl st.db := by
  refine ⟨?_, indexes_satisfied hdb hp hr⟩
  intro d hd
  cases h : db.tables d.name with
  | none => exact created_satisfies wf hp hr hd h
  | some tb => exact existing_satisfies wf hnames hdb hp hr hd h

theorem planAll_fixpoint {N : Nat} {decl : Declared} {db : Db} {ops : List Op} {st : St}
    (wf : WFDecl N decl) (hnames : (decl.map DTable.name).Nodup) (hdb : WFDb N decl db)
    (hp : planAll N decl db = some ops) (hr : run ops (St.initial db) = some st) :
    planAll N decl st.db = some [] :=
  plan_idempotent (planAll_converges wf hnames hdb hp hr)

theorem not_satisfies_of_pending {N : Nat} {decl : Declared} {db : Db} {x : Op} {l : List Op}
    (h : planAll N decl db = some (x :: l)) : ¬ Satisfies N decl db := by
  intro hs
  rw [plan_idempotent hs] at h
  cases h

theorem not_satisfies_of_rejected {N : Nat} {decl : Declared} {db : Db}
    (h : planAll N decl db = none) : ¬ Satisfies N decl db := by
  intro hs
  rw [plan_idempotent hs] at h
  cases h

def bareDecl : Declared := [⟨7, fun _ => none, fun _ => none, [], []⟩]

def noIdDb : Db := ⟨fun t => if t = 7 then some ⟨fun _ => none, [], []⟩ else none, []⟩

theorem missingId_rejected :
    WFDecl 4 bareDecl ∧ planAll 4 bareDecl noIdDb = none := by
  refine ⟨⟨by decide, ?_⟩, rfl⟩
  intro d hd
  simp only [bareDecl, List.mem_singleton] at hd
  subst hd
  exact ⟨fun _ _ => ⟨rfl, rfl⟩, fun _ _ => ⟨rfl, rfl⟩, fun _ h => absurd rfl h⟩

def okCols : Name → Option Col := fun n =>
  if n = 0 then some ⟨Ty.text, false, false, false⟩
  else if n < 4 then some ⟨Ty.timestamp, true, false, false⟩
  else none

def indexedDecl : Declared := [⟨7, fun _ => none, fun _ => none, [], [[0]]⟩]

def twinIndexDb : Db :=
  ⟨fun t => if t = 7 then some ⟨okCols, [], []⟩ else none, [⟨7, [0], false⟩, ⟨7, [0], true⟩]⟩

theorem twinIndex_breaks_convergence :
    ∃ ops st, planAll 4 indexedDecl twinIndexDb = some ops
      ∧ run ops (St.initial twinIndexDb) = some st
      ∧ planAll 4 indexedDecl st.db = some [Op.createIndex 7 [0]]
      ∧ ¬ Satisfies 4 indexedDecl st.db := by
  exact ⟨_, _, rfl, rfl, rfl, not_satisfies_of_pending rfl⟩

end DbSchema
