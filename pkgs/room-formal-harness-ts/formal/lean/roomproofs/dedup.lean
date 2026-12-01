import roomproofs.authority

namespace roomproofs

variable {S C E : Type}

theorem setOutcome_stable (d : Nat → Option (Outcome E)) (cid id : Nat) (o x : Outcome E)
    (hc : d cid = none) (h : d id = some o) : setOutcome d cid x id = some o := by
  simp only [setOutcome]
  split
  · rename_i hid; subst hid; rw [hc] at h; simp at h
  · exact h

theorem storageCommit_dedup_stable (st : Store E) (cid id : Nat) (es : List (Entry E))
    (o : Outcome E) (h : st.dedup id = some o) :
    (storageCommit st cid es).dedup id = some o := by
  unfold storageCommit
  obtain ⟨d, hd⟩ : ∃ d, st.dedup cid = d := ⟨_, rfl⟩
  cases d with
  | some _ => simp only [hd]; exact h
  | none => simp only [hd]; exact setOutcome_stable st.dedup cid id o _ hd h

theorem commit_dedup_stable (g : Game S C E) (s : Server S E) (now cid actor id : Nat)
    (fc : Bool) (evs : List E) (o : Outcome E) (h : s.store.dedup id = some o) :
    (commit g s now cid actor fc evs).store.dedup id = some o :=
  storageCommit_dedup_stable _ _ _ _ _ h

theorem record_dedup_stable (s : Server S E) (cid code id : Nat) (o : Outcome E)
    (hd : s.store.dedup cid = none) (h : s.store.dedup id = some o) :
    (record s cid code).store.dedup id = some o :=
  setOutcome_stable s.store.dedup cid id o _ hd h

theorem decideFresh_dedup_stable (g : Game S C E) (s : Server S E) (now cid actor id : Nat)
    (fc : Bool) (payload : C) (o : Outcome E) (hd : s.store.dedup cid = none)
    (h : s.store.dedup id = some o) :
    (decideFresh g s now cid actor fc payload).1.store.dedup id = some o := by
  unfold decideFresh
  by_cases ha : g.authorized actor payload = false
  · simp only [ha, ↓reduceIte]; exact record_dedup_stable s cid 1 id o hd h
  · simp only [ha, Bool.false_eq_true, ↓reduceIte]
    cases hh : g.handle s.state payload actor with
    | none => exact record_dedup_stable s cid 2 id o hd h
    | some evs =>
      cases evs with
      | nil => exact h
      | cons e es => exact commit_dedup_stable g s now cid actor id fc _ o h

theorem apply_dedup_stable (g : Game S C E) (s : Server S E) (a : Action C) (id : Nat)
    (o : Outcome E) (h : s.store.dedup id = some o) :
    (apply g s a).store.dedup id = some o := by
  cases a with
  | client now conn claimed cid ts payload =>
    show (clientCommand g s now conn claimed cid ts payload).1.store.dedup id = some o
    rcases cc_cases g s now conn claimed cid ts payload with
      h0 | h0 | ⟨o', h0⟩ | ⟨c, _, _, _, hd, h0⟩
    · rw [h0]; exact h
    · rw [h0]; exact h
    · rw [h0]; exact h
    · rw [h0]; exact decideFresh_dedup_stable g s now cid c.actor id true payload o hd h
  | inject now identity cid payload =>
    show (injectCommand g s now identity cid payload).1.store.dedup id = some o
    unfold injectCommand
    by_cases ht : isTrustedId cid = false
    · simp only [ht, ↓reduceIte]; exact h
    · simp only [ht, Bool.false_eq_true, ↓reduceIte]
      obtain ⟨d, hd⟩ : ∃ d, s.store.dedup cid = d := ⟨_, rfl⟩
      cases d with
      | some o' => simp only [hd]; exact h
      | none =>
        simp only [hd]
        exact decideFresh_dedup_stable g s now cid identity id false payload o hd h
  | mint now available =>
    show (mintCommand g s now available).store.dedup id = some o
    unfold mintCommand mintCommandG
    cases hh : g.availability s.state available now with
    | none => exact h
    | some evs =>
      cases evs with
      | nil => exact h
      | cons e es =>
        by_cases hc : (s.store.dedup (mintId s.store.log.length)).isSome = true
        · simp only [hc, true_and, ↓reduceIte]; exact h
        · simp only [hc, and_false, Bool.false_eq_true, ↓reduceIte]
          exact commit_dedup_stable g s now _ serviceActor id false _ o h
  | register c =>
    show (register s c).store.dedup id = some o
    unfold register
    by_cases hr : registerGate s c = true
    · simp only [hr, ↓reduceIte]; exact h
    · simp only [hr, Bool.false_eq_true, ↓reduceIte]; exact h
  | unregister id' => exact h
  | restart => exact h

theorem run_dedup_stable (g : Game S C E) (id : Nat) (o : Outcome E) :
    ∀ (acts : List (Action C)) (s : Server S E), s.store.dedup id = some o →
      (run g s acts).store.dedup id = some o
  | [], _, h => h
  | a :: as, s, h => run_dedup_stable g id o as (apply g s a) (apply_dedup_stable g s a id o h)

theorem replay_returns_first_outcome (g : Game S C E) (s : Server S E)
    (now conn claimed cid ts : Nat) (payload : C) (c : Conn) (o : Outcome E)
    (hf : findConn s.conns conn = some c) (hg : clientGate true claimed c.actor cid = false)
    (hw : canWrite s.conns c = true) (hd : s.store.dedup cid = some o) :
    clientCommand g s now conn claimed cid ts payload = (s, Reply.replay o) :=
  cc_replay g s now conn claimed cid ts payload c o hf hg hw hd

theorem decideFresh_settles (g : Game S C E) (s : Server S E) (now cid actor : Nat)
    (fc : Bool) (payload : C) (hd : s.store.dedup cid = none) :
    (decideFresh g s now cid actor fc payload).1 = s ∨
    ((decideFresh g s now cid actor fc payload).1.store.dedup cid).isSome = true := by
  unfold decideFresh
  by_cases ha : g.authorized actor payload = false
  · simp [ha, record, setOutcome]
  · simp only [ha, Bool.false_eq_true, ↓reduceIte]
    cases hh : g.handle s.state payload actor with
    | none => simp [record, setOutcome]
    | some evs =>
      cases evs with
      | nil => exact Or.inl rfl
      | cons e es => right; simp [commit, storageCommit, hd, setOutcome]

theorem client_command_idempotent (g : Game S C E) (s : Server S E)
    (now conn claimed cid ts : Nat) (payload : C) :
    (clientCommand g (clientCommand g s now conn claimed cid ts payload).1
      now conn claimed cid ts payload).1 =
    (clientCommand g s now conn claimed cid ts payload).1 := by
  rcases cc_cases g s now conn claimed cid ts payload with
    h0 | h0 | ⟨o, h0⟩ | ⟨c, hf, hg, hw, hd, h0⟩
  · simp only [h0]
  · simp only [h0]
  · simp only [h0]
  · rcases decideFresh_settles g s now cid c.actor true payload hd with hA | hB
    · rw [h0, hA, h0, hA]
    · obtain ⟨o, ho⟩ := Option.isSome_iff_exists.mp hB
      have hconns := decideFresh_conns g s now cid c.actor true payload
      have hf' : findConn (decideFresh g s now cid c.actor true payload).1.conns conn = some c := by
        rw [hconns]; exact hf
      have hw' : canWrite (decideFresh g s now cid c.actor true payload).1.conns c = true := by
        rw [hconns]; exact hw
      rw [h0]
      rw [cc_replay g _ now conn claimed cid ts payload c o hf' hg hw' ho]

theorem retry_replays_committed_outcome (g : Game S C E) (s : Server S E)
    (now conn claimed cid ts : Nat) (payload : C) (es : List (Entry E))
    (h : (clientCommand g s now conn claimed cid ts payload).2 = Reply.committed es) :
    (clientCommand g (clientCommand g s now conn claimed cid ts payload).1
      now conn claimed cid ts payload).2 = Reply.replay (Outcome.committed es) := by
  rcases cc_cases g s now conn claimed cid ts payload with
    h0 | h0 | ⟨o, h0⟩ | ⟨c, hf, hg, hw, hd, h0⟩
  · rw [h0] at h; simp at h
  · rw [h0] at h; simp at h
  · rw [h0] at h; simp at h
  · rw [h0] at h
    obtain ⟨_, ho, _, _⟩ := decideFresh_committed g s now cid c.actor true payload es hd h
    have hconns := decideFresh_conns g s now cid c.actor true payload
    have hf' : findConn (decideFresh g s now cid c.actor true payload).1.conns conn = some c := by
      rw [hconns]; exact hf
    have hw' : canWrite (decideFresh g s now cid c.actor true payload).1.conns c = true := by
      rw [hconns]; exact hw
    rw [h0]
    rw [cc_replay g _ now conn claimed cid ts payload c _ hf' hg hw' ho]

theorem isMintId_mintId (n : Nat) : isMintId (mintId n) = true := by
  unfold isMintId mintId
  simp only [decide_eq_true_eq]
  omega

theorem system_commit_fresh (g : Game S C E) (s : Server S E) (h : Inv g s) :
    s.store.dedup (mintId s.store.log.length) = none := by
  obtain ⟨d, hd⟩ : ∃ d, s.store.dedup (mintId s.store.log.length) = d := ⟨_, rfl⟩
  cases d with
  | none => exact hd
  | some o =>
    exfalso
    have := h.mintFresh _ (isMintId_mintId _) (by rw [hd]; rfl)
    exact Nat.lt_irrefl _ this

theorem mint_always_commits (g : Game S C E) (s : Server S E) (now : Nat) (available : Bool)
    (e : E) (es : List E) (h : Inv g s)
    (hh : g.availability s.state available now = some (e :: es)) :
    (mintCommand g s now available).store.log.length = s.store.log.length + (es.length + 1) ∧
    (mintCommand g s now available).store.dedup (mintId s.store.log.length) ≠ none := by
  have hn := system_commit_fresh g s h
  unfold mintCommand mintCommandG
  rw [hh]
  simp [hn, commit, storageCommit, length_stamp, setOutcome]

end roomproofs
