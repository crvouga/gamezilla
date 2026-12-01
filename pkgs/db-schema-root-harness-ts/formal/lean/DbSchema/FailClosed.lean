import DbSchema.Evolution

namespace DbSchema

theorem collect_none_of_mem {α β : Type} {l : List α} {f : α → Option (List β)} {a : α}
    (ha : a ∈ l) (hf : f a = none) : collect l f = none := by
  induction l with
  | nil => cases ha
  | cons x xs ih =>
      unfold collect
      cases hx : f x with
      | none => rfl
      | some ys =>
          rcases List.mem_cons.mp ha with h | h
          · subst h
            rw [hx] at hf
            cases hf
          · simp [ih h]

theorem plan_rejects_unknown_column {N : Nat} {d : DTable} {tb : Table} {db : Db} {n : Name}
    {col : Col} (htb : db.tables d.name = some tb) (hn : n < N) (hc : tb.cols n = some col)
    (hd : d.desiredTy n = none) (hr : d.retired n = none) : planTable N d db = none := by
  unfold planTable
  rw [htb]
  simp only
  split
  · rfl
  · rw [collect_none_of_mem (List.mem_range.mpr hn) (a := n)]
    unfold colRepair
    simp [hc, hd, hr]

theorem plan_rejects_type_change {N : Nat} {d : DTable} {tb : Table} {db : Db} {n : Name}
    {col : Col} {ty : Ty} (htb : db.tables d.name = some tb) (hn : n < N)
    (hc : tb.cols n = some col) (hd : d.desiredTy n = some ty) (hne : col.ty ≠ ty) :
    planTable N d db = none := by
  unfold planTable
  rw [htb]
  simp only
  split
  · rfl
  · rw [collect_none_of_mem (List.mem_range.mpr hn) (a := n)]
    unfold colRepair
    simp [hc, hd, hne]

theorem plan_rejects_retired_type_change {N : Nat} {d : DTable} {tb : Table} {db : Db}
    {n : Name} {col : Col} {ty : Ty} (htb : db.tables d.name = some tb) (hn : n < N)
    (hc : tb.cols n = some col) (hd : d.desiredTy n = none) (hr : d.retired n = some ty)
    (hne : col.ty ≠ ty) : planTable N d db = none := by
  unfold planTable
  rw [htb]
  simp only
  split
  · rfl
  · rw [collect_none_of_mem (List.mem_range.mpr hn) (a := n)]
    unfold colRepair
    simp [hc, hd, hr, hne]

theorem plan_rejects_unique_on_existing_table {N : Nat} {d : DTable} {tb : Table} {db : Db}
    {u : List Name} (htb : db.tables d.name = some tb) (hu : u ∈ d.uniques)
    (hmiss : u ∉ tb.uniques) : planTable N d db = none := by
  unfold planTable
  rw [htb]
  simp only
  have : uniqueDrift d tb = true := by
    simp only [uniqueDrift, List.any_eq_true]
    exact ⟨u, hu, by simpa using hmiss⟩
  simp [this]

theorem plan_rejects_nullable_id {N : Nat} {d : DTable} {tb : Table} {db : Db} {col : Col}
    {ty : Ty} (hN : idName < N) (htb : db.tables d.name = some tb)
    (hc : tb.cols idName = some col) (hd : d.desiredTy idName = some ty)
    (hnul : col.nullable = true) (hty : col.ty = ty) : planTable N d db = none := by
  unfold planTable
  rw [htb]
  simp only
  split
  · rfl
  · rw [collect_none_of_mem (List.mem_range.mpr hN) (a := idName)]
    unfold colRepair
    simp [hc, hd, hty, hnul]

theorem plan_never_drops_valid_index {decl : Declared} {db : Db} {t : Name} {cols : List Name}
    (h : Op.dropInvalidIndex t cols ∈ planIndexes decl db) :
    ∃ ix, ix ∈ db.indexes ∧ ix.valid = false ∧ ix.table = t ∧ ix.cols = cols := by
  unfold planIndexes at h
  rcases List.mem_append.mp h with h1 | h1
  · rw [List.mem_map] at h1
    obtain ⟨ix, hix, heq⟩ := h1
    obtain ⟨rfl, rfl⟩ : ix.table = t ∧ ix.cols = cols := by
      simp [Op.dropInvalidIndex.injEq] at heq
      exact heq
    rw [List.mem_filter] at hix
    refine ⟨ix, hix.1, ?_, rfl, rfl⟩
    simpa using (Bool.and_eq_true_iff.mp hix.2).1
  · rw [List.mem_flatMap] at h1
    obtain ⟨d, _, hd⟩ := h1
    rw [List.mem_filterMap] at hd
    obtain ⟨cs, _, hcs⟩ := hd
    split at hcs
    · cases hcs
    · simp at hcs

theorem run_keeps_tables {ops : List Op} {st st' : St} (h : run ops st = some st')
    {t : Name} {tb : Table} (ht : st.db.tables t = some tb) :
    ∃ tb', st'.db.tables t = some tb' := by
  obtain ⟨tb', h', _⟩ := run_refines h t tb ht
  exact ⟨tb', h'⟩

theorem run_keeps_columns {ops : List Op} {st st' : St} (h : run ops st = some st')
    {t : Name} {tb : Table} (ht : st.db.tables t = some tb) {n : Name} {col : Col}
    (hc : tb.cols n = some col) :
    ∃ tb' col', st'.db.tables t = some tb' ∧ tb'.cols n = some col' ∧ col'.ty = col.ty := by
  obtain ⟨tb', h', ⟨r1, _⟩⟩ := run_refines h t tb ht
  obtain ⟨col', hc', hty, _⟩ := r1 n col hc
  exact ⟨tb', col', h', hc', hty⟩

theorem planTables_swap {N : Nat} {d1 d2 : DTable} {rest : Declared} {db : Db}
    {A B R : List Op} (h1 : planTable N d1 db = some A) (h2 : planTable N d2 db = some B)
    (hr : collect rest (planTable N · db) = some R) :
    planTables N (d1 :: d2 :: rest) db = some (A ++ (B ++ R))
    ∧ planTables N (d2 :: d1 :: rest) db = some (B ++ (A ++ R)) := by
  unfold planTables
  simp [collect, h1, h2, hr]

theorem planTables_none_swap {N : Nat} {d1 d2 : DTable} {rest : Declared} {db : Db} :
    planTables N (d1 :: d2 :: rest) db = none ↔ planTables N (d2 :: d1 :: rest) db = none := by
  unfold planTables
  simp only [collect]
  cases a : planTable N d1 db <;> cases b : planTable N d2 db <;>
    cases c : collect rest (planTable N · db) <;> simp

structure Engine where
  transactionalDdl : Bool

def admits (e : Engine) (ops : List Op) : Bool := e.transactionalDdl || ops.length ≤ 1

theorem admits_atomic {e : Engine} {ops : List Op} (h : admits e ops = true)
    (hnt : e.transactionalDdl = false) : ops.length ≤ 1 := by
  simpa [admits, hnt] using h

end DbSchema
