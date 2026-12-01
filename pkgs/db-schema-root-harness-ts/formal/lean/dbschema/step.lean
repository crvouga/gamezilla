import dbschema.compat

namespace DbSchema

theorem setTable_same (db : Db) (t : Name) (tb : Table) :
    (db.setTable t tb).tables t = some tb := by
  simp [Db.setTable]

theorem setTable_other (db : Db) (t u : Name) (tb : Table) (h : u ≠ t) :
    (db.setTable t tb).tables u = db.tables u := by
  simp [Db.setTable, h]

theorem refines_setTable {db : Db} {t : Name} {tb tb' : Table}
    (h : db.tables t = some tb) (r : TableRefines tb tb') :
    Refines db (db.setTable t tb') := by
  intro u tbu hu
  by_cases hut : u = t
  · subst hut
    rw [h] at hu
    cases hu
    exact ⟨tb', setTable_same db u tb', r⟩
  · exact ⟨tbu, by rw [setTable_other db t u tb' hut]; exact hu, TableRefines.refl tbu⟩

theorem refines_newTable {db : Db} {t : Name} {tb : Table} (h : db.tables t = none) :
    Refines db (db.setTable t tb) := by
  intro u tbu hu
  by_cases hut : u = t
  · subst hut
    rw [h] at hu
    cases hu
  · exact ⟨tbu, by rw [setTable_other db t u tb hut]; exact hu, TableRefines.refl tbu⟩

theorem refines_sameTables {db db' : Db} (h : db'.tables = db.tables) : Refines db db' := by
  intro t tb ht
  exact ⟨tb, by rw [h]; exact ht, TableRefines.refl tb⟩

theorem rowsLE_map_backfill (c : Name) (e : Expr) :
    ∀ rs : List Row, RowsLE rs (rs.map (fun r =>
      match r c with
      | none => upd r c (e.eval r)
      | some _ => r))
  | [] => trivial
  | r :: rs => by
      refine ⟨?_, rowsLE_map_backfill c e rs⟩
      intro n v hn
      cases hc : r c with
      | none =>
          have hne : n ≠ c := by
            intro h
            subst h
            rw [hc] at hn
            cases hn
          simp [upd, hne, hn, hc]
      | some w => simpa [hc] using hn

theorem refines_withRows (tb : Table) (rows' : List Row) (h : RowsLE tb.rows rows') :
    TableRefines tb { tb with rows := rows' } := by
  refine ⟨?_, ?_, h, rfl⟩
  · intro _ col hc
    exact ⟨col, hc, rfl, id⟩
  · intro n col' h1 h0
    simp only at h1
    rw [h0] at h1
    cases h1

theorem refines_addColumn (tb : Table) (c : Name) (ty : Ty) (hc : hasCol tb c = false) :
    TableRefines tb { tb with cols := upd tb.cols c (some (addedCol ty)) } := by
  have hnone : tb.cols c = none := by simpa [hasCol] using hc
  refine ⟨?_, ?_, RowsLE.refl _, rfl⟩
  · intro n col h
    have hne : n ≠ c := by
      intro e
      subst e
      rw [hnone] at h
      cases h
    exact ⟨col, by simp [upd, hne, h], rfl, id⟩
  · intro n col' h1 h0
    by_cases hn : n = c
    · subst hn
      simp [upd] at h1
      subst h1
      rfl
    · simp [upd, hn] at h1
      rw [h0] at h1
      cases h1

theorem refines_updateCol (tb : Table) (c : Name) (f : Col → Col)
    (hty : ∀ x, (f x).ty = x.ty)
    (hnull : ∀ x, x.nullable = true → (f x).nullable = true) :
    TableRefines tb (updateCol tb c f) := by
  refine ⟨?_, ?_, RowsLE.refl _, rfl⟩
  · intro n col h
    by_cases hn : n = c
    · subst hn
      exact ⟨f col, by simp [updateCol, h], hty col, hnull col⟩
    · exact ⟨col, by simp [updateCol, hn, h], rfl, id⟩
  · intro n col' h1 h0
    by_cases hn : n = c
    · subst hn
      simp [updateCol, h0] at h1
    · simp [updateCol, hn, h0] at h1

end DbSchema
