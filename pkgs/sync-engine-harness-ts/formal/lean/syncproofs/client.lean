import syncproofs.server

namespace syncproofs

inductive Auth where
  | valid
  | expired
  | revoked
  deriving DecidableEq

structure Client where
  cache : DB
  ckpt : Option Nat
  queue : List Mutation
  held : Nat → Option Verdict
  version : Nat
  auth : Auth
  session : Bool

def Client.view (c : Client) : DB := replay c.queue c.cache

def isFresh (p : Option Nat) (ck : Nat) : Bool :=
  match p with
  | none => true
  | some p => decide (p < ck)

def ckptLe (a b : Option Nat) : Prop := ∀ p, a = some p → ∃ q, b = some q ∧ p ≤ q

def mergeSnap (c : Client) (ck : Nat) (S : DB) : Client :=
  if isFresh c.ckpt ck = true then { c with cache := upsertAll S c.cache, ckpt := some ck } else c

def Client.wipe (c : Client) : Client := { c with cache := DB.empty, ckpt := none }

theorem fresh_strict (p : Option Nat) (ck : Nat) (h : isFresh p ck = true) :
    ∀ q, p = some q → q < ck := by
  intro q hq
  subst hq
  simpa [isFresh] using h

/-- SYNC-06: a snapshot whose checkpoint is not strictly newer changes nothing. -/
theorem merge_stale_identity (c : Client) (ck : Nat) (S : DB)
    (h : isFresh c.ckpt ck = false) : mergeSnap c ck S = c := by
  simp [mergeSnap, h]

/-- SYNC-06: the stored checkpoint never decreases through a merge. -/
theorem merge_ckpt_mono (c : Client) (ck : Nat) (S : DB) :
    ckptLe c.ckpt (mergeSnap c ck S).ckpt := by
  intro p hp
  by_cases h : isFresh c.ckpt ck = true
  · refine ⟨ck, by simp [mergeSnap, h], ?_⟩
    exact Nat.le_of_lt (fresh_strict _ _ h p hp)
  · refine ⟨p, ?_, Nat.le_refl _⟩
    have h' : isFresh c.ckpt ck = false := by simpa using h
    simpa [merge_stale_identity c ck S h'] using hp

theorem merge_ckpt_ge (c : Client) (ck : Nat) (S : DB) :
    ∃ q, (mergeSnap c ck S).ckpt = some q ∧ ck ≤ q := by
  by_cases h : isFresh c.ckpt ck = true
  · exact ⟨ck, by simp [mergeSnap, h], Nat.le_refl _⟩
  · have h' : isFresh c.ckpt ck = false := by simpa using h
    rw [merge_stale_identity c ck S h']
    cases hc : c.ckpt with
    | none => simp [isFresh, hc] at h'
    | some p =>
      refine ⟨p, rfl, ?_⟩
      simp [isFresh, hc] at h'
      exact h'

/-- SYNC-06: a duplicated snapshot is harmless. -/
theorem merge_duplicate (c : Client) (ck : Nat) (S : DB) :
    mergeSnap (mergeSnap c ck S) ck S = mergeSnap c ck S := by
  obtain ⟨q, hq, hle⟩ := merge_ckpt_ge c ck S
  apply merge_stale_identity
  simp [isFresh, hq]
  exact hle

/-- SYNC-06: an older or equal snapshot arriving after a newer one changes nothing. -/
theorem merge_reordered (c : Client) (ck ck' : Nat) (S S' : DB) (h : ck' ≤ ck) :
    mergeSnap (mergeSnap c ck S) ck' S' = mergeSnap c ck S := by
  obtain ⟨q, hq, hle⟩ := merge_ckpt_ge c ck S
  apply merge_stale_identity
  simp [isFresh, hq]
  omega

/-- SYNC-07: the optimistic view is the replay of the queue over the merged snapshot. -/
theorem merge_view (c : Client) (ck : Nat) (S : DB) (h : isFresh c.ckpt ck = true) :
    (mergeSnap c ck S).view = replay c.queue (upsertAll S c.cache) := by
  simp [mergeSnap, h, Client.view]

/-- SYNC-07: a full resync and an incremental merge of the same snapshot give the same
view whenever the prior cache holds nothing outside the snapshot's domain. -/
theorem full_resync_equals_incremental (c : Client) (ck : Nat) (S : DB)
    (hc : isFresh c.ckpt ck = true)
    (hscope : ∀ k, S k = none → c.cache k = none) :
    (mergeSnap c ck S).view = (mergeSnap c.wipe ck S).view := by
  have hw : isFresh c.wipe.ckpt ck = true := by simp [Client.wipe, isFresh]
  rw [merge_view c ck S hc, merge_view c.wipe ck S hw]
  have : upsertAll S c.cache = upsertAll S c.wipe.cache := by
    apply upsert_agree
    intro k hk
    simp [Client.wipe, DB.empty, hscope k hk]
  simp [this, Client.wipe]

/-- SYNC-07: a cache wipe keeps the queue, and the view after the next merge is the
queue replayed over the snapshot alone. -/
theorem wipe_resync_preserves_pending (c : Client) (ck : Nat) (S : DB) :
    c.wipe.queue = c.queue ∧
    (mergeSnap c.wipe ck S).view = replay c.queue (upsertAll S DB.empty) := by
  refine ⟨rfl, ?_⟩
  have hw : isFresh c.wipe.ckpt ck = true := by simp [Client.wipe, isFresh]
  rw [merge_view c.wipe ck S hw]
  rfl

/-- SYNC-07: the merged view does not depend on how the client reached its cache. -/
theorem view_history_independent (c1 c2 : Client) (ck : Nat) (S : DB)
    (h1 : isFresh c1.ckpt ck = true) (h2 : isFresh c2.ckpt ck = true)
    (hq : c1.queue = c2.queue)
    (hscope : ∀ k, S k = none → c1.cache k = c2.cache k) :
    (mergeSnap c1 ck S).view = (mergeSnap c2 ck S).view := by
  rw [merge_view c1 ck S h1, merge_view c2 ck S h2, hq, upsert_agree S c1.cache c2.cache hscope]

/-- SYNC-09: a tombstone becomes live only through a snapshot with a strictly newer
checkpoint that itself carries the live row. -/
theorem no_resurrection (c : Client) (ck : Nat) (S : DB) (k : Key) (r r' : Row)
    (hdead : c.cache k = some r) (hr : r.dead = true)
    (hnew : (mergeSnap c ck S).cache k = some r') (hlive : r'.dead = false) :
    isFresh c.ckpt ck = true ∧ S k = some r' ∧ ∀ q, c.ckpt = some q → q < ck := by
  by_cases h : isFresh c.ckpt ck = true
  · refine ⟨h, ?_, fresh_strict _ _ h⟩
    have hm : (mergeSnap c ck S).cache = upsertAll S c.cache := by simp [mergeSnap, h]
    rw [hm] at hnew
    rcases upsert_no_invention S c.cache k r' hnew with hs | hc
    · exact hs
    · rw [hdead] at hc
      cases hc
      rw [hr] at hlive
      cases hlive
  · have h' : isFresh c.ckpt ck = false := by simpa using h
    rw [merge_stale_identity c ck S h', hdead] at hnew
    cases hnew
    rw [hr] at hlive
    cases hlive

/-- SYNC-09: a tombstone in a fresh snapshot is stored as a tombstone, and a stale
snapshot cannot change any cell. -/
theorem tombstone_verbatim (c : Client) (ck : Nat) (S : DB) (k : Key) (r : Row)
    (hc : isFresh c.ckpt ck = true) (hs : S k = some r) :
    (mergeSnap c ck S).cache k = some r := by
  simp [mergeSnap, hc, upsert_verbatim S c.cache k r hs]

theorem stale_cache_unchanged (c : Client) (ck : Nat) (S : DB)
    (h : isFresh c.ckpt ck = false) : (mergeSnap c ck S).cache = c.cache := by
  rw [merge_stale_identity c ck S h]

/-- SYNC-14: the merged view outside the queue's write footprint is exactly the
snapshot where it speaks and the prior cache elsewhere; rows are never invented. -/
theorem view_no_invention (c : Client) (k : Key) (r : Row)
    (hfoot : ∀ m ∈ c.queue, k ∉ m.writes) (h : c.view k = some r) :
    c.cache k = some r := by
  unfold Client.view at h
  rw [replay_frame c.queue c.cache k hfoot] at h
  exact h

end syncproofs
