import syncproofs.model

namespace syncproofs

inductive Verdict where
  | applied
  | rejected
  deriving DecidableEq

structure Server where
  db : DB
  verdict : Nat → Option Verdict
  effects : Nat → Nat
  ckpt : Nat
  accepts : Nat → Bool

def setV {α : Type} (f : Nat → Option α) (k : Nat) (v : α) : Nat → Option α :=
  fun j => if j = k then some v else f j

def bump (f : Nat → Nat) (k : Nat) : Nat → Nat :=
  fun j => if j = k then f j + 1 else f j

def process1 (s : Server) (m : Mutation) : Server × Verdict :=
  match s.verdict m.id with
  | some v => (s, v)
  | none =>
    match m.run s.db with
    | some d =>
      ({ s with db := d, verdict := setV s.verdict m.id Verdict.applied,
                effects := bump s.effects m.id, ckpt := s.ckpt + 1 }, Verdict.applied)
    | none =>
      ({ s with verdict := setV s.verdict m.id Verdict.rejected }, Verdict.rejected)

def processBatch : Server → List Mutation → Server × List (Nat × Verdict)
  | s, [] => (s, [])
  | s, m :: ms =>
    let r := process1 s m
    let rest := processBatch r.1 ms
    (rest.1, (m.id, r.2) :: rest.2)

inductive Reply where
  | upgradeRequired
  | verdicts (vs : List (Nat × Verdict))

def handle (s : Server) (ver : Nat) (ms : List Mutation) : Server × Reply :=
  if s.accepts ver = true then
    let r := processBatch s ms
    (r.1, Reply.verdicts r.2)
  else (s, Reply.upgradeRequired)

def SrvInv (s : Server) : Prop :=
  ∀ id, s.effects id ≤ 1 ∧ (1 ≤ s.effects id → s.verdict id = some Verdict.applied)

theorem process1_stable (s : Server) (m : Mutation) (id : Nat) (v : Verdict)
    (h : s.verdict id = some v) : (process1 s m).1.verdict id = some v := by
  unfold process1
  cases hv : s.verdict m.id with
  | some w => simpa using h
  | none =>
    cases hr : m.run s.db with
    | some d =>
      simp only [setV]
      split
      · rename_i e; subst e; rw [hv] at h; cases h
      · exact h
    | none =>
      simp only [setV]
      split
      · rename_i e; subst e; rw [hv] at h; cases h
      · exact h

/-- SYNC-03: a recorded verdict never changes across a batch. -/
theorem processBatch_stable (ms : List Mutation) : ∀ (s : Server) (id : Nat) (v : Verdict),
    s.verdict id = some v → (processBatch s ms).1.verdict id = some v := by
  induction ms with
  | nil => intro s id v h; exact h
  | cons m ms ih =>
    intro s id v h
    exact ih _ id v (process1_stable s m id v h)

theorem process1_recorded (s : Server) (m : Mutation) :
    (process1 s m).1.verdict m.id = some (process1 s m).2 := by
  unfold process1
  cases hv : s.verdict m.id with
  | some w => simpa using hv
  | none =>
    cases hr : m.run s.db <;> simp [setV]

/-- SYNC-04: reprocessing a recorded mutation is the identity and returns the stored verdict. -/
theorem process1_duplicate (s : Server) (m : Mutation) (v : Verdict)
    (h : s.verdict m.id = some v) : process1 s m = (s, v) := by
  simp [process1, h]

theorem processBatch_sound (ms : List Mutation) : ∀ (s : Server) (p : Nat × Verdict),
    p ∈ (processBatch s ms).2 → (processBatch s ms).1.verdict p.1 = some p.2 := by
  induction ms with
  | nil => intro s p hp; simp [processBatch] at hp
  | cons m ms ih =>
    intro s p hp
    simp only [processBatch, List.mem_cons] at hp ⊢
    rcases hp with hp | hp
    · subst hp
      exact processBatch_stable ms _ _ _ (process1_recorded s m)
    · exact ih _ p hp

/-- SYNC-04: processing the same batch twice equals processing it once, state and replies. -/
theorem processBatch_idempotent (ms : List Mutation) : ∀ (s : Server),
    processBatch (processBatch s ms).1 ms = processBatch s ms := by
  induction ms with
  | nil => intro s; rfl
  | cons m ms ih =>
    intro s
    have hrec : (processBatch (process1 s m).1 ms).1.verdict m.id = some (process1 s m).2 :=
      processBatch_stable ms _ _ _ (process1_recorded s m)
    simp only [processBatch]
    rw [process1_duplicate _ m _ hrec]
    simp only []
    rw [ih]

theorem processBatch_accepts (ms : List Mutation) : ∀ (s : Server),
    (processBatch s ms).1.accepts = s.accepts := by
  induction ms with
  | nil => intro s; rfl
  | cons m ms ih =>
    intro s
    have h1 : (process1 s m).1.accepts = s.accepts := by
      unfold process1
      cases hv : s.verdict m.id with
      | some w => rfl
      | none => cases hr : m.run s.db <;> rfl
    simp only [processBatch]
    rw [ih, h1]

theorem handle_idempotent (s : Server) (ver : Nat) (ms : List Mutation) :
    handle (handle s ver ms).1 ver ms = handle s ver ms := by
  unfold handle
  by_cases h : s.accepts ver = true
  · simp [h, processBatch_accepts, processBatch_idempotent]
  · simp [h]

/-- SYNC-10: an unaccepted protocol version changes nothing and is answered
`upgradeRequired`. -/
theorem handle_unaccepted (s : Server) (ver : Nat) (ms : List Mutation)
    (h : s.accepts ver = false) : handle s ver ms = (s, Reply.upgradeRequired) := by
  simp [handle, h]

theorem process1_inv (s : Server) (m : Mutation) (hs : SrvInv s) :
    SrvInv (process1 s m).1 := by
  intro j
  cases hv : s.verdict m.id with
  | some w => simpa [process1, hv] using hs j
  | none =>
    have h0 : s.effects m.id = 0 := by
      rcases Nat.eq_zero_or_pos (s.effects m.id) with h | h
      · exact h
      · have := (hs m.id).2 h
        rw [hv] at this; cases this
    cases hr : m.run s.db with
    | some d =>
      simp only [process1, hv, hr, setV, bump]
      by_cases e : j = m.id
      · subst e; simp [h0]
      · simpa [e] using hs j
    | none =>
      simp only [process1, hv, hr, setV]
      by_cases e : j = m.id
      · subst e; simp [h0]
      · simpa [e] using hs j

theorem processBatch_inv (ms : List Mutation) : ∀ (s : Server), SrvInv s →
    SrvInv (processBatch s ms).1 := by
  induction ms with
  | nil => intro s h; exact h
  | cons m ms ih => intro s h; exact ih _ (process1_inv s m h)

theorem handle_inv (s : Server) (ver : Nat) (ms : List Mutation) (h : SrvInv s) :
    SrvInv (handle s ver ms).1 := by
  unfold handle
  by_cases a : s.accepts ver = true
  · simpa [a] using processBatch_inv ms s h
  · simpa [a] using h

theorem handle_stable (s : Server) (ver : Nat) (ms : List Mutation) (id : Nat) (v : Verdict)
    (h : s.verdict id = some v) : (handle s ver ms).1.verdict id = some v := by
  unfold handle
  by_cases a : s.accepts ver = true
  · simpa [a] using processBatch_stable ms s id v h
  · simpa [a] using h

theorem handle_sound (s : Server) (ver : Nat) (ms : List Mutation) (vs : List (Nat × Verdict))
    (hr : (handle s ver ms).2 = Reply.verdicts vs) :
    ∀ p ∈ vs, (handle s ver ms).1.verdict p.1 = some p.2 := by
  unfold handle at hr ⊢
  by_cases a : s.accepts ver = true
  · simp only [a, ite_true] at hr ⊢
    cases hr
    intro p hp
    exact processBatch_sound ms s p hp
  · simp [a] at hr

/-- SYNC-02 (server): a rejected mutation leaves the database untouched. -/
theorem process1_rejected_db (s : Server) (m : Mutation) (hv : s.verdict m.id = none)
    (hr : m.run s.db = none) : (process1 s m).1.db = s.db := by
  simp [process1, hv, hr]

theorem process1_ckpt_mono (s : Server) (m : Mutation) : s.ckpt ≤ (process1 s m).1.ckpt := by
  unfold process1
  cases hv : s.verdict m.id with
  | some w => simp
  | none => cases hr : m.run s.db <;> simp

theorem processBatch_ckpt_mono (ms : List Mutation) : ∀ (s : Server),
    s.ckpt ≤ (processBatch s ms).1.ckpt := by
  induction ms with
  | nil => intro s; exact Nat.le_refl _
  | cons m ms ih =>
    intro s
    exact Nat.le_trans (process1_ckpt_mono s m) (ih _)

theorem handle_ckpt_mono (s : Server) (ver : Nat) (ms : List Mutation) :
    s.ckpt ≤ (handle s ver ms).1.ckpt := by
  unfold handle
  by_cases a : s.accepts ver = true
  · simpa [a] using processBatch_ckpt_mono ms s
  · simp [a]

end syncproofs
