import roomproofs.dedup

namespace roomproofs

variable {S C E : Type}

theorem storageCommit_log_prefix (st : Store E) (cid : Nat) (es : List (Entry E)) :
    st.log <+: (storageCommit st cid es).log := by
  unfold storageCommit
  obtain ⟨d, hd⟩ : ∃ d, st.dedup cid = d := ⟨_, rfl⟩
  cases d with
  | some _ => simp only [hd]; exact List.prefix_refl _
  | none => simp only [hd]; exact List.prefix_append _ _

theorem decideFresh_log_prefix (g : Game S C E) (s : Server S E) (now cid actor : Nat)
    (fc : Bool) (payload : C) :
    s.store.log <+: (decideFresh g s now cid actor fc payload).1.store.log := by
  unfold decideFresh
  by_cases ha : g.authorized actor payload = false
  · simp only [ha, ↓reduceIte]; exact List.prefix_refl _
  · simp only [ha, Bool.false_eq_true, ↓reduceIte]
    cases hh : g.handle s.state payload actor with
    | none => exact List.prefix_refl _
    | some evs =>
      cases evs with
      | nil => exact List.prefix_refl _
      | cons e es => exact storageCommit_log_prefix _ _ _

theorem apply_log_prefix (g : Game S C E) (s : Server S E) (a : Action C) :
    s.store.log <+: (apply g s a).store.log := by
  cases a with
  | client now conn claimed cid ts payload =>
    show s.store.log <+: (clientCommand g s now conn claimed cid ts payload).1.store.log
    rcases cc_cases g s now conn claimed cid ts payload with
      h0 | h0 | ⟨o, h0⟩ | ⟨c, _, _, _, _, h0⟩
    · rw [h0]; exact List.prefix_refl _
    · rw [h0]; exact List.prefix_refl _
    · rw [h0]; exact List.prefix_refl _
    · rw [h0]; exact decideFresh_log_prefix g s now cid c.actor true payload
  | inject now identity cid payload =>
    show s.store.log <+: (injectCommand g s now identity cid payload).1.store.log
    unfold injectCommand
    by_cases ht : isTrustedId cid = false
    · simp only [ht, ↓reduceIte]; exact List.prefix_refl _
    · simp only [ht, Bool.false_eq_true, ↓reduceIte]
      obtain ⟨d, hd⟩ : ∃ d, s.store.dedup cid = d := ⟨_, rfl⟩
      cases d with
      | some o' => simp only [hd]; exact List.prefix_refl _
      | none => simp only [hd]; exact decideFresh_log_prefix g s now cid identity false payload
  | mint now available =>
    show s.store.log <+: (mintCommand g s now available).store.log
    unfold mintCommand mintCommandG
    cases hh : g.availability s.state available now with
    | none => exact List.prefix_refl _
    | some evs =>
      cases evs with
      | nil => exact List.prefix_refl _
      | cons e es =>
        by_cases hc : (s.store.dedup (mintId s.store.log.length)).isSome = true
        · simp only [hc, true_and, ↓reduceIte]; exact List.prefix_refl _
        · simp only [hc, and_false, Bool.false_eq_true, ↓reduceIte]
          exact storageCommit_log_prefix _ _ _
  | register c =>
    show s.store.log <+: (register s c).store.log
    unfold register
    by_cases hr : registerGate s c = true
    · simp only [hr, ↓reduceIte]; exact List.prefix_refl _
    · simp only [hr, Bool.false_eq_true, ↓reduceIte]; exact List.prefix_refl _
  | unregister id => exact List.prefix_refl _
  | restart => exact List.prefix_refl _

theorem run_log_prefix (g : Game S C E) :
    ∀ (acts : List (Action C)) (s : Server S E), s.store.log <+: (run g s acts).store.log
  | [], _ => List.prefix_refl _
  | a :: as, s =>
    List.IsPrefix.trans (apply_log_prefix g s a) (run_log_prefix g as (apply g s a))

theorem restart_preserves_store (g : Game S C E) (s : Server S E) :
    (restart g s).store = s.store := rfl

theorem restart_state_unchanged (g : Game S C E) (s : Server S E) (h : Inv g s) :
    (restart g s).state = s.state := h.fold.symm

theorem restart_idempotent (g : Game S C E) (s : Server S E) :
    restart g (restart g s) = restart g s := rfl

theorem restart_depends_only_on_store (g : Game S C E) (s t : Server S E)
    (h : s.store.log = t.store.log) : (restart g s).state = (restart g t).state := by
  simp [restart, h]

theorem committed_state_is_function_of_log (g : Game S C E) (s t : Server S E)
    (hs : Inv g s) (ht : Inv g t) (h : s.store.log = t.store.log) : s.state = t.state := by
  rw [hs.fold, ht.fold, h]

theorem acknowledged_commit_survives_restart (g : Game S C E) (s : Server S E)
    (now conn claimed cid ts : Nat) (payload : C) (es : List (Entry E))
    (h : (clientCommand g s now conn claimed cid ts payload).2 = Reply.committed es) :
    (restart g (clientCommand g s now conn claimed cid ts payload).1).store.dedup cid =
        some (Outcome.committed es) ∧
      ∀ x ∈ es, x ∈ (restart g (clientCommand g s now conn claimed cid ts payload).1).store.log := by
  rcases cc_cases g s now conn claimed cid ts payload with
    h0 | h0 | ⟨o, h0⟩ | ⟨c, hf, hg, hw, hd, h0⟩
  · rw [h0] at h; simp at h
  · rw [h0] at h; simp at h
  · rw [h0] at h; simp at h
  · rw [h0] at h
    obtain ⟨hl, ho, _, _⟩ := decideFresh_committed g s now cid c.actor true payload es hd h
    rw [h0]
    refine ⟨ho, ?_⟩
    intro x hx
    show x ∈ (decideFresh g s now cid c.actor true payload).1.store.log
    rw [hl]
    exact List.mem_append_right _ hx

theorem retry_after_restart_replays_first_outcome (g : Game S C E) (s : Server S E)
    (now conn claimed cid ts : Nat) (payload : C) (es : List (Entry E))
    (h : (clientCommand g s now conn claimed cid ts payload).2 = Reply.committed es) :
    (clientCommand g (restart g (clientCommand g s now conn claimed cid ts payload).1)
      now conn claimed cid ts payload).2 = Reply.replay (Outcome.committed es) ∧
    (clientCommand g (restart g (clientCommand g s now conn claimed cid ts payload).1)
      now conn claimed cid ts payload).1 =
      restart g (clientCommand g s now conn claimed cid ts payload).1 := by
  rcases cc_cases g s now conn claimed cid ts payload with
    h0 | h0 | ⟨o, h0⟩ | ⟨c, hf, hg, hw, hd, h0⟩
  · rw [h0] at h; simp at h
  · rw [h0] at h; simp at h
  · rw [h0] at h; simp at h
  · rw [h0] at h
    obtain ⟨_, ho, _, _⟩ := decideFresh_committed g s now cid c.actor true payload es hd h
    have hconns := decideFresh_conns g s now cid c.actor true payload
    have hf' : findConn (restart g (decideFresh g s now cid c.actor true payload).1).conns conn
        = some c := by
      show findConn (decideFresh g s now cid c.actor true payload).1.conns conn = some c
      rw [hconns]; exact hf
    have hw' : canWrite (restart g (decideFresh g s now cid c.actor true payload).1).conns c
        = true := by
      show canWrite (decideFresh g s now cid c.actor true payload).1.conns c = true
      rw [hconns]; exact hw
    have ho' : (restart g (decideFresh g s now cid c.actor true payload).1).store.dedup cid =
        some (Outcome.committed es) := ho
    rw [h0, cc_replay g _ now conn claimed cid ts payload c _ hf' hg hw' ho']
    exact ⟨rfl, rfl⟩

end roomproofs
