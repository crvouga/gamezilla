import dbschema.step

namespace DbSchema

theorem step_refines {op : Op} {st st' : St} (h : step op st = some st') :
    Refines st.db st'.db := by
  cases op with
  | createTable t cols uniques =>
      simp only [step] at h
      split at h
      · rename_i hg
        cases h
        exact refines_newTable hg.1
      · cases h
  | addColumn t c ty =>
      simp only [step] at h
      split at h
      · cases h
      · rename_i tb htb
        split at h
        · rename_i hg
          cases h
          exact refines_setTable htb (refines_addColumn tb c ty hg.2)
        · cases h
  | backfill t c e =>
      simp only [step] at h
      split at h
      · cases h
      · rename_i tb htb
        split at h
        · cases h
          exact refines_setTable htb (refines_withRows tb _ (rowsLE_map_backfill c e tb.rows))
        · cases h
  | createIndex t cols =>
      simp only [step] at h
      split at h
      · cases h
      · rename_i tb htb
        split at h
        · cases h
          exact refines_sameTables rfl
        · cases h
  | dropInvalidIndex t cols =>
      simp only [step] at h
      split at h
      · cases h
        exact refines_sameTables rfl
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
            exact refines_setTable htb (refines_updateCol tb c _ (fun _ => rfl) (fun _ _ => rfl))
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
            exact refines_setTable htb (refines_updateCol tb c _ (fun _ => rfl) (fun _ hn => hn))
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
            exact refines_setTable htb (refines_updateCol tb c _ (fun _ => rfl) (fun _ hn => hn))
          · cases h

theorem run_refines : ∀ {ops : List Op} {st st' : St}, run ops st = some st' →
    Refines st.db st'.db
  | [], st, st', h => by
      simp [run] at h
      subst h
      exact Refines.refl _
  | op :: ops, st, st', h => by
      unfold run at h
      split at h
      · cases h
      · rename_i st1 h1
        exact Refines.trans (step_refines h1) (run_refines h)

end DbSchema
