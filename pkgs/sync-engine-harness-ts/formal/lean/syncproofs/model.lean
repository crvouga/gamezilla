namespace syncproofs

structure Row where
  ver : Nat
  dead : Bool
  val : Nat

abbrev Key := Nat

abbrev DB := Key → Option Row

def DB.empty : DB := fun _ => none

structure Mutation where
  id : Nat
  seq : Nat
  writes : List Key
  run : DB → Option DB
  frame : ∀ db db', run db = some db' → ∀ k, k ∉ writes → db' k = db k

def applyM (m : Mutation) (db : DB) : DB :=
  match m.run db with
  | some d => d
  | none => db

def replay : List Mutation → DB → DB
  | [], db => db
  | m :: q, db => replay q (applyM m db)

theorem replay_append (q1 q2 : List Mutation) (db : DB) :
    replay (q1 ++ q2) db = replay q2 (replay q1 db) := by
  induction q1 generalizing db with
  | nil => rfl
  | cons m q ih => simp [replay, ih]

/-- SYNC-08: a mutation refused at its point in the replay changes nothing and
does not affect the replay outcome of any other pending mutation. -/
theorem refused_isolation (m : Mutation) (q1 q2 : List Mutation) (db : DB)
    (h : m.run (replay q1 db) = none) :
    replay (q1 ++ m :: q2) db = replay (q1 ++ q2) db := by
  rw [replay_append, replay_append]
  simp [replay, applyM, h]

theorem applyM_frame (m : Mutation) (db : DB) (k : Key) (h : k ∉ m.writes) :
    applyM m db k = db k := by
  unfold applyM
  cases hr : m.run db with
  | none => rfl
  | some d => exact m.frame db d hr k h

/-- SYNC-14 (frame): keys that no pending mutation writes are untouched by
replay, so the optimistic view outside the queue's footprint is exactly the
merged snapshot. -/
theorem replay_frame (q : List Mutation) (db : DB) (k : Key)
    (h : ∀ m ∈ q, k ∉ m.writes) : replay q db k = db k := by
  induction q generalizing db with
  | nil => rfl
  | cons m q ih =>
    simp only [replay]
    rw [ih _ (fun m' hm' => h m' (List.mem_cons_of_mem _ hm'))]
    exact applyM_frame m db k (h m (List.mem_cons_self ..))

def upsertAll (S c : DB) : DB := fun k =>
  match S k with
  | some r => some r
  | none => c k

/-- SYNC-09: a snapshot row, tombstone or live, is stored verbatim. -/
theorem upsert_verbatim (S c : DB) (k : Key) (r : Row) (h : S k = some r) :
    upsertAll S c k = some r := by
  simp [upsertAll, h]

/-- SYNC-09: absence from a snapshot is not deletion and not creation. -/
theorem upsert_absent (S c : DB) (k : Key) (h : S k = none) :
    upsertAll S c k = c k := by
  simp [upsertAll, h]

/-- SYNC-14: merging never invents a row outside the snapshot and the prior cache. -/
theorem upsert_no_invention (S c : DB) (k : Key) (r : Row)
    (h : upsertAll S c k = some r) : S k = some r ∨ c k = some r := by
  unfold upsertAll at h
  cases hs : S k with
  | none => right; simpa [hs] using h
  | some r' => left; simpa [hs] using h

/-- SYNC-07: caches that agree outside the snapshot's domain merge to the same cache. -/
theorem upsert_agree (S c1 c2 : DB) (h : ∀ k, S k = none → c1 k = c2 k) :
    upsertAll S c1 = upsertAll S c2 := by
  funext k
  unfold upsertAll
  split
  · rfl
  · rename_i hk; exact h k hk

theorem upsert_idem (S c : DB) : upsertAll S (upsertAll S c) = upsertAll S c := by
  funext k
  unfold upsertAll
  split <;> rfl

def project (a : Key → Bool) (db : DB) : DB := fun k => if a k = true then db k else none

/-- SYNC-14: an authorised projection contains only authorised rows. -/
theorem project_authorised (a : Key → Bool) (db : DB) (k : Key) (r : Row)
    (h : project a db k = some r) : a k = true := by
  unfold project at h
  split at h
  · assumption
  · cases h

theorem project_sub (a : Key → Bool) (db : DB) (k : Key) (r : Row)
    (h : project a db k = some r) : db k = some r := by
  unfold project at h
  split at h
  · exact h
  · cases h

end syncproofs
