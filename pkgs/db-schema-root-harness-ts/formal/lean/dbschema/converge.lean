import dbschema.plan

namespace DbSchema

def TableSatisfies (N : Nat) (d : DTable) (tb : Table) : Prop :=
  (∀ n, n < N → ∀ ty, d.desiredTy n = some ty →
      ∃ col, tb.cols n = some col ∧ col.ty = ty ∧ col.narrow = false
        ∧ (n = idName → col.nullable = false) ∧ (n ≠ idName → col.nullable = true))
  ∧ (∀ n, n < N → d.desiredTy n = none → ∀ ty, d.retired n = some ty →
      ∃ col, tb.cols n = some col ∧ col.ty = ty ∧ col.narrow = false ∧ col.nullable = true)
  ∧ (∀ n, d.desiredTy n = none → d.retired n = none → tb.cols n = none)
  ∧ (∀ n col, isDefaultName n = true → tb.cols n = some col → col.hasDefault = false)
  ∧ (∀ u, u ∈ d.uniques → u ∈ tb.uniques)

def IndexesSatisfied (decl : Declared) (db : Db) : Prop :=
  (∀ ix, ix ∈ db.indexes → decl.any (fun d => d.name == ix.table) = true → ix.valid = true)
  ∧ (∀ d, d ∈ decl → ∀ cols, cols ∈ d.indexes →
      ∃ ix, ix ∈ db.indexes ∧ ix.table = d.name ∧ ix.cols = cols ∧ ix.valid = true)

def Satisfies (N : Nat) (decl : Declared) (db : Db) : Prop :=
  (∀ d, d ∈ decl → ∃ tb, db.tables d.name = some tb ∧ TableSatisfies N d tb)
  ∧ IndexesSatisfied decl db

theorem collect_nil {α β : Type} (l : List α) (f : α → Option (List β))
    (h : ∀ a, a ∈ l → f a = some []) : collect l f = some [] := by
  induction l with
  | nil => rfl
  | cons a as ih =>
      simp only [collect, h a List.mem_cons_self, ih (fun b hb => h b (List.mem_cons_of_mem _ hb))]
      rfl

theorem planTable_nil_of_satisfies {N : Nat} {d : DTable} {tb : Table} {db : Db}
    (hdb : db.tables d.name = some tb) (hs : TableSatisfies N d tb) :
    planTable N d db = some [] := by
  obtain ⟨c1, c2, c3, c4, c5⟩ := hs
  have hu : uniqueDrift d tb = false := by
    simp only [uniqueDrift, List.any_eq_false]
    intro u hu
    simpa using c5 u hu
  have hrep : collect (List.range N) (colRepair d tb) = some [] := by
    apply collect_nil
    intro n hn
    have hnN : n < N := List.mem_range.mp hn
    unfold colRepair
    cases hc : tb.cols n with
    | none =>
        by_cases hn0 : n = idName
        · subst hn0
          obtain ⟨col', hc', _⟩ := c1 idName hnN Ty.text rfl
          rw [hc] at hc'
          cases hc'
        · simp [hn0]
    | some col =>
        cases hd : d.desiredTy n with
        | some ty =>
            obtain ⟨col', hc', hty, hnar, hid, hnid⟩ := c1 n hnN ty hd
            rw [hc] at hc'
            cases hc'
            have hne : ¬ (col.ty ≠ ty) := by simpa using hty
            by_cases hn0 : n = idName
            · have := hid hn0
              simp [hne, hn0, this, widenIf, hnar]
            · have := hnid hn0
              simp [hne, hn0, this, widenIf, hnar]
        | none =>
            cases hr : d.retired n with
            | none =>
                have := c3 n hd hr
                rw [hc] at this
                cases this
            | some ty =>
                obtain ⟨col', hc', hty, hnar, hnul⟩ := c2 n hnN hd ty hr
                rw [hc] at hc'
                cases hc'
                simp [hty, widenIf, hnar, hnul]
  have hdef : (List.range N).flatMap (colDefaultDrop d tb) = [] := by
    simp only [List.flatMap_eq_nil_iff]
    intro n _
    unfold colDefaultDrop
    cases hc : tb.cols n with
    | none => rfl
    | some col =>
        by_cases hdn : isDefaultName n = true
        · simp [c4 n col hdn hc]
        · simp [hdn]
  have hret : (List.range N).flatMap (retiredAdd d tb) = [] := by
    simp only [List.flatMap_eq_nil_iff]
    intro n hn
    have hnN : n < N := List.mem_range.mp hn
    unfold retiredAdd
    cases hr : d.retired n with
    | none => rfl
    | some ty =>
        cases hd : d.desiredTy n with
        | some ty' =>
            obtain ⟨col, hc, _⟩ := c1 n hnN ty' hd
            simp [hc]
        | none =>
            obtain ⟨col, hc, _⟩ := c2 n hnN hd ty hr
            simp [hc]
  have hdecl : (List.range N).flatMap (declAdd d tb) = [] := by
    simp only [List.flatMap_eq_nil_iff]
    intro n hn
    have hnN : n < N := List.mem_range.mp hn
    unfold declAdd
    cases hd : d.desiredTy n with
    | none => rfl
    | some ty =>
        obtain ⟨col, hc, _⟩ := c1 n hnN ty hd
        simp [hc]
  have hbf : (List.range N).flatMap (declBackfill d tb) = [] := by
    simp only [List.flatMap_eq_nil_iff]
    intro n hn
    have hnN : n < N := List.mem_range.mp hn
    unfold declBackfill
    cases hf : (d.cols n).bind (·.fill) with
    | none => rfl
    | some e =>
        cases hd : d.desiredTy n with
        | none =>
            have : (d.cols n).bind (·.fill) = none := by
              cases hcc : d.cols n with
              | none => rfl
              | some dc =>
                  have : d.desiredTy n = some dc.ty := by
                    unfold DTable.desiredTy at hd ⊢
                    cases hm : managedTy n <;> simp_all
                  rw [hd] at this
                  cases this
            rw [hf] at this
            cases this
        | some ty =>
            obtain ⟨col, hc, _⟩ := c1 n hnN ty hd
            simp [hc]
  simp [planTable, hdb, hu, hrep, hdef, hret, hdecl, hbf]

end DbSchema

namespace DbSchema

theorem planTables_nil_of_satisfies {N : Nat} {decl : Declared} {db : Db}
    (h : ∀ d, d ∈ decl → ∃ tb, db.tables d.name = some tb ∧ TableSatisfies N d tb) :
    planTables N decl db = some [] := by
  unfold planTables
  apply collect_nil
  intro d hd
  obtain ⟨tb, htb, hs⟩ := h d hd
  exact planTable_nil_of_satisfies htb hs

theorem planIndexes_nil_of_satisfies {decl : Declared} {db : Db}
    (h : IndexesSatisfied decl db) : planIndexes decl db = [] := by
  obtain ⟨h1, h2⟩ := h
  unfold planIndexes
  have hdrop : db.indexes.filter (fun ix => ix.valid == false
      && decl.any (fun d => d.name == ix.table)) = [] := by
    rw [List.filter_eq_nil_iff]
    intro ix hix
    have := h1 ix hix
    by_cases hd : decl.any (fun d => d.name == ix.table) = true
    · simp [this, hd]
    · simp [hd]
  have hcreate : decl.flatMap (fun d => d.indexes.filterMap (fun cols =>
      if indexPresent db d.name cols then none else some (Op.createIndex d.name cols))) = [] := by
    simp only [List.flatMap_eq_nil_iff]
    intro d hd
    rw [List.filterMap_eq_nil_iff]
    intro cols hcols
    obtain ⟨ix, hix, ht, hc, hv⟩ := h2 d hd cols hcols
    have : indexPresent db d.name cols = true := by
      unfold indexPresent
      rw [List.any_eq_true]
      exact ⟨ix, hix, by simp [ht, hc, hv]⟩
    simp [this]
  rw [hdrop, hcreate]
  rfl

theorem plan_idempotent {N : Nat} {decl : Declared} {db : Db} (h : Satisfies N decl db) :
    planAll N decl db = some [] := by
  obtain ⟨ht, hi⟩ := h
  unfold planAll
  rw [planTables_nil_of_satisfies ht, planIndexes_nil_of_satisfies hi]
  rfl

end DbSchema
