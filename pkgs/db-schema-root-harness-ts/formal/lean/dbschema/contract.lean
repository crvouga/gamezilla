import dbschema.safety

namespace DbSchema

structure App where
  uses : List (Name × List (Name × Ty))

def Supports (A : App) (db : Db) : Prop :=
  ∀ t cs, (t, cs) ∈ A.uses → ∃ tb, db.tables t = some tb
    ∧ (∀ c ty, (c, ty) ∈ cs → ∃ col, tb.cols c = some col ∧ col.ty = ty)
    ∧ (∀ n col, tb.cols n = some col → (∀ p ∈ cs, p.1 ≠ n) → col.nullable = true)

theorem supports_of_refines {A : App} {db db' : Db} (r : Refines db db')
    (h : Supports A db) : Supports A db' := by
  intro t cs hmem
  obtain ⟨tb, htb, reads, writes⟩ := h t cs hmem
  obtain ⟨tb', htb', ⟨r1, r2, _, _⟩⟩ := r t tb htb
  refine ⟨tb', htb', ?_, ?_⟩
  · intro c ty hcy
    obtain ⟨col, hcol, hty⟩ := reads c ty hcy
    obtain ⟨col', hcol', hty', _⟩ := r1 c col hcol
    exact ⟨col', hcol', hty'.trans hty⟩
  · intro n col' hcol' hnot
    cases hb : tb.cols n with
    | none => exact r2 n col' hcol' hb
    | some col =>
        obtain ⟨col'', hcol'', _, hnull⟩ := r1 n col hb
        rw [hcol'] at hcol''
        cases hcol''
        exact hnull (writes n col hb hnot)

theorem run_supports {A : App} {ops : List Op} {st st' : St} (h : run ops st = some st')
    (s : Supports A st.db) : Supports A st'.db :=
  supports_of_refines (run_refines h) s

theorem run_preserves_cells {ops : List Op} {st st' : St} (h : run ops st = some st')
    (t : Name) (tb : Table) (ht : st.db.tables t = some tb) :
    ∃ tb', st'.db.tables t = some tb' ∧ RowsLE tb.rows tb'.rows
      ∧ tb.rows.length = tb'.rows.length ∧ tb.uniques = tb'.uniques := by
  obtain ⟨tb', htb', ⟨_, _, rows, uniques⟩⟩ := run_refines h t tb ht
  exact ⟨tb', htb', rows, rows.length_eq, uniques⟩

theorem setTable_keeps_none {db : Db} {t u : Name} {tb0 tb : Table}
    (ht : db.tables t = some tb0) (hu : db.tables u = none) :
    (db.setTable t tb).tables u = none := by
  by_cases h : u = t
  · subst h
    rw [ht] at hu
    cases hu
  · rw [setTable_other db t u tb h]
    exact hu

theorem step_created {op : Op} {st st' : St} (h : step op st = some st') :
    (∀ t, t ∈ st.created → t ∈ st'.created)
    ∧ (∀ t, st.db.tables t = none → st'.db.tables t ≠ none → t ∈ st'.created) := by
  cases op with
  | createTable t cols uniques =>
      simp only [step] at h
      split at h
      · cases h
        refine ⟨fun u hu => List.mem_cons_of_mem _ hu, ?_⟩
        intro u hnone hsome
        by_cases hut : u = t
        · subst hut
          exact List.mem_cons_self
        · exfalso
          apply hsome
          rw [setTable_other _ t u _ hut]
          exact hnone
      · cases h
  | addColumn t c ty =>
      simp only [step] at h
      split at h
      · cases h
      · rename_i tb htb
        split at h
        · cases h
          refine ⟨fun _ hu => hu, ?_⟩
          intro u hnone hsome
          exact absurd (setTable_keeps_none htb hnone) hsome
        · cases h
  | backfill t c e =>
      simp only [step] at h
      split at h
      · cases h
      · rename_i tb htb
        split at h
        · cases h
          refine ⟨fun _ hu => hu, ?_⟩
          intro u hnone hsome
          exact absurd (setTable_keeps_none htb hnone) hsome
        · cases h
  | createIndex t cols =>
      simp only [step] at h
      split at h
      · cases h
      · rename_i tb htb
        split at h
        · cases h
          exact ⟨fun _ hu => hu, fun u hn hs => absurd hn hs⟩
        · cases h
  | dropInvalidIndex t cols =>
      simp only [step] at h
      split at h
      · cases h
        exact ⟨fun _ hu => hu, fun u hn hs => absurd hn hs⟩
      · cases h
  | dropNotNull t c =>
      simp only [step] at h
      split at h
      · cases h
      · rename_i tb htb
        split at h
        · cases h
        · rename_i col hcol
          split at h
          · cases h
            refine ⟨fun _ hu => hu, ?_⟩
            intro u hnone hsome
            exact absurd (setTable_keeps_none htb hnone) hsome
          · cases h
  | widenInteger t c =>
      simp only [step] at h
      split at h
      · cases h
      · rename_i tb htb
        split at h
        · cases h
        · rename_i col hcol
          split at h
          · cases h
            refine ⟨fun _ hu => hu, ?_⟩
            intro u hnone hsome
            exact absurd (setTable_keeps_none htb hnone) hsome
          · cases h
  | dropDefault t c =>
      simp only [step] at h
      split at h
      · cases h
      · rename_i tb htb
        split at h
        · cases h
        · rename_i col hcol
          split at h
          · cases h
            refine ⟨fun _ hu => hu, ?_⟩
            intro u hnone hsome
            exact absurd (setTable_keeps_none htb hnone) hsome
          · cases h

theorem run_created : ∀ {ops : List Op} {st st' : St}, run ops st = some st' →
    (∀ t, t ∈ st.created → t ∈ st'.created)
    ∧ (∀ t, st.db.tables t = none → st'.db.tables t ≠ none → t ∈ st'.created)
  | [], st, st', h => by
      simp [run] at h
      subst h
      exact ⟨fun _ hu => hu, fun t hn hs => absurd hn hs⟩
  | op :: ops, st, st', h => by
      unfold run at h
      split at h
      · cases h
      · rename_i st1 h1
        obtain ⟨a1, b1⟩ := step_created h1
        obtain ⟨a2, b2⟩ := run_created h
        refine ⟨fun t ht => a2 t (a1 t ht), ?_⟩
        intro t hnone hsome
        by_cases h1' : st1.db.tables t = none
        · exact b2 t h1' hsome
        · exact a2 t (b1 t hnone h1')

theorem unique_indexes_only_on_new_tables {ops : List Op} {st st' : St}
    (h : run ops st = some st') (t : Name) (tb' : Table)
    (ht' : st'.db.tables t = some tb') (_hu : tb'.uniques ≠ []) :
    t ∈ st'.created ∨ ∃ tb, st.db.tables t = some tb ∧ tb.uniques = tb'.uniques := by
  cases hold : st.db.tables t with
  | none =>
      left
      exact (run_created h).2 t hold (by rw [ht']; simp)
  | some tb =>
      right
      obtain ⟨tb2, h2, _, _, hun⟩ := run_preserves_cells h t tb hold
      rw [ht'] at h2
      cases h2
      exact ⟨tb, rfl, hun⟩

end DbSchema
