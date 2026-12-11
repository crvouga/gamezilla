import dbschema.plan

namespace DbSchema

def Expr.isConst : Expr → Bool
  | .const _ => true
  | _ => false

def rowsOf (db : Db) (t : Name) : Nat :=
  match db.tables t with
  | some tb => tb.rows.length
  | none => 0

def lockedRows : Op → Db → Nat
  | .backfill t _ e, db => if e.isConst then 0 else rowsOf db t
  | .widenInteger t _, db => rowsOf db t
  | _, _ => 0

def withinBudget (K : Nat) (ops : List Op) (db : Db) : Bool :=
  ops.all (fun op => decide (lockedRows op db ≤ K))

def LockedWithin (K : Nat) : List Op → St → Prop
  | [], _ => True
  | op :: ops, st => lockedRows op st.db ≤ K ∧ ∀ st1, step op st = some st1 → LockedWithin K ops st1

theorem step_new_table_empty {op : Op} {st st' : St} {t : Name} {tb' : Table}
    (h : step op st = some st') (hn : st.db.tables t = none) (ht : st'.db.tables t = some tb') :
    tb'.rows = [] := by
  cases op with
  | createTable u cols uniques =>
      simp only [step] at h
      split at h
      · cases h
        by_cases htu : t = u
        · subst htu
          simp [Db.setTable] at ht
          rw [← ht]
        · simp [Db.setTable, htu, hn] at ht
      · cases h
  | addColumn u c ty =>
      simp only [step] at h
      split at h
      · cases h
      · rename_i tb hu
        split at h
        · cases h
          by_cases htu : t = u
          · subst htu
            rw [hn] at hu
            cases hu
          · simp [Db.setTable, htu, hn] at ht
        · cases h
  | backfill u c e =>
      simp only [step] at h
      split at h
      · cases h
      · rename_i tb hu
        split at h
        · cases h
          by_cases htu : t = u
          · subst htu
            rw [hn] at hu
            cases hu
          · simp [Db.setTable, htu, hn] at ht
        · cases h
  | createIndex u cols =>
      simp only [step] at h
      split at h
      · cases h
      · split at h
        · cases h
          simp [hn] at ht
        · cases h
  | dropInvalidIndex u cols =>
      simp only [step] at h
      split at h
      · cases h
        simp [hn] at ht
      · cases h
  | dropNotNull u c =>
      simp only [step] at h
      split at h
      · cases h
      · rename_i tb hu
        split at h
        · cases h
        · split at h
          · cases h
            by_cases htu : t = u
            · subst htu
              rw [hn] at hu
              cases hu
            · simp [modCol, Db.setTable, htu, hn] at ht
          · cases h
  | widenInteger u c =>
      simp only [step] at h
      split at h
      · cases h
      · rename_i tb hu
        split at h
        · cases h
        · split at h
          · cases h
            by_cases htu : t = u
            · subst htu
              rw [hn] at hu
              cases hu
            · simp [modCol, Db.setTable, htu, hn] at ht
          · cases h
  | dropDefault u c =>
      simp only [step] at h
      split at h
      · cases h
      · rename_i tb hu
        split at h
        · cases h
        · split at h
          · cases h
            by_cases htu : t = u
            · subst htu
              rw [hn] at hu
              cases hu
            · simp [modCol, Db.setTable, htu, hn] at ht
          · cases h

theorem step_rowsOf {op : Op} {st st' : St} (h : step op st = some st') (t : Name) :
    rowsOf st'.db t = rowsOf st.db t := by
  cases hb : st.db.tables t with
  | some tb =>
      obtain ⟨tb', htb', ⟨_, _, rows, _⟩⟩ := step_refines h t tb hb
      simp [rowsOf, hb, htb', RowsLE.length_eq rows]
  | none =>
      cases ha : st'.db.tables t with
      | none => simp [rowsOf, hb, ha]
      | some tb' =>
          have := step_new_table_empty h hb ha
          simp [rowsOf, hb, ha, this]

theorem lockedRows_step {op op' : Op} {st st' : St} (h : step op st = some st') :
    lockedRows op' st'.db = lockedRows op' st.db := by
  cases op' <;> simp [lockedRows, step_rowsOf h]

theorem run_locked_within : ∀ {K : Nat} {ops : List Op} {st : St},
    withinBudget K ops st.db = true → LockedWithin K ops st
  | _, [], _, _ => trivial
  | K, op :: ops, st, hb => by
      simp only [withinBudget, List.all_cons, Bool.and_eq_true, decide_eq_true_eq] at hb
      refine ⟨hb.1, fun st1 hs => run_locked_within ?_⟩
      simp only [withinBudget, List.all_eq_true, decide_eq_true_eq]
      intro op' hop'
      rw [lockedRows_step hs]
      exact (List.all_eq_true.mp hb.2 op' hop') |> of_decide_eq_true

def planGuarded (N K : Nat) (decl : Declared) (db : Db) : Option (List Op) :=
  match planAll N decl db with
  | some ops => if withinBudget K ops db then some ops else none
  | none => none

theorem planGuarded_sub {N K : Nat} {decl : Declared} {db : Db} {ops : List Op}
    (h : planGuarded N K decl db = some ops) : planAll N decl db = some ops := by
  unfold planGuarded at h
  split at h
  · rename_i ops' hp
    split at h
    · cases h
      exact hp
    · cases h
  · cases h

theorem planGuarded_locked {N K : Nat} {decl : Declared} {db : Db} {ops : List Op}
    (h : planGuarded N K decl db = some ops) : LockedWithin K ops (St.initial db) := by
  apply run_locked_within
  unfold planGuarded at h
  split at h
  · split at h
    · rename_i hw
      cases h
      exact hw
    · cases h
  · cases h

theorem const_backfill_locks_nothing {t c : Name} {v : Val} {db : Db} :
    lockedRows (.backfill t c (.const v)) db = 0 := by
  simp [lockedRows, Expr.isConst]

theorem metadata_ops_lock_nothing {op : Op} {db : Db}
    (h : ∀ t c e, op = .backfill t c e → e.isConst = true)
    (hw : ∀ t c, op ≠ .widenInteger t c) : lockedRows op db = 0 := by
  cases op with
  | backfill t c e => simp [lockedRows, h t c e rfl]
  | widenInteger t c => exact absurd rfl (hw t c)
  | _ => rfl

end DbSchema
