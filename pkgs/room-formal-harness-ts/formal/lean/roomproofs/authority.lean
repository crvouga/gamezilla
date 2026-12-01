import roomproofs.invariants

namespace roomproofs

variable {S C E : Type}

def Reply.isCommitted : Reply E → Bool
  | .committed _ => true
  | _ => false

def Quiet (s s' : Server S E) : Prop :=
  s'.store.log = s.store.log ∧ s'.state = s.state ∧ s'.conns = s.conns ∧
    ∀ id es, s'.store.dedup id = some (Outcome.committed es) ↔
      s.store.dedup id = some (Outcome.committed es)

theorem quiet_refl (s : Server S E) : Quiet s s :=
  ⟨rfl, rfl, rfl, fun _ _ => Iff.rfl⟩

theorem record_quiet (s : Server S E) (cid code : Nat) (hd : s.store.dedup cid = none) :
    Quiet s (record s cid code) := by
  refine ⟨rfl, rfl, rfl, ?_⟩
  intro id es
  simp only [record, setOutcome]
  split
  · rename_i hid; subst hid; simp [hd]
  · exact Iff.rfl

theorem decideFresh_quiet (g : Game S C E) (s : Server S E) (now cid actor : Nat) (fc : Bool)
    (payload : C) (hd : s.store.dedup cid = none)
    (h : (decideFresh g s now cid actor fc payload).2.isCommitted = false) :
    Quiet s (decideFresh g s now cid actor fc payload).1 := by
  unfold decideFresh at h ⊢
  by_cases ha : g.authorized actor payload = false
  · simp only [ha, ↓reduceIte]; exact record_quiet s cid 1 hd
  · simp only [ha, Bool.false_eq_true, ↓reduceIte] at h ⊢
    cases hh : g.handle s.state payload actor with
    | none => simp only [hh] at h ⊢; exact record_quiet s cid 2 hd
    | some evs =>
      cases evs with
      | nil => exact quiet_refl s
      | cons e es => simp [hh, Reply.isCommitted] at h

theorem decideFresh_committed (g : Game S C E) (s : Server S E) (now cid actor : Nat)
    (fc : Bool) (payload : C) (es : List (Entry E)) (hd : s.store.dedup cid = none)
    (h : (decideFresh g s now cid actor fc payload).2 = Reply.committed es) :
    (decideFresh g s now cid actor fc payload).1.store.log = s.store.log ++ es ∧
    (decideFresh g s now cid actor fc payload).1.store.dedup cid =
      some (Outcome.committed es) ∧
    es ≠ [] ∧
    ∀ x ∈ es, x.actor = actor ∧ x.ts = now ∧ x.fromConn = fc ∧ s.store.log.length < x.seq := by
  unfold decideFresh at h ⊢
  by_cases ha : g.authorized actor payload = false
  · simp [ha] at h
  · simp only [ha, Bool.false_eq_true, ↓reduceIte] at h ⊢
    cases hh : g.handle s.state payload actor with
    | none => simp [hh] at h
    | some evs =>
      cases evs with
      | nil => simp [hh] at h
      | cons e rest =>
        simp only [hh] at h ⊢
        injection h with h
        subst h
        refine ⟨?_, ?_, ?_, ?_⟩
        · simp [commit, storageCommit, hd]
        · simp [commit, storageCommit, hd, setOutcome]
        · simp [stamp]
        · intro x hx
          have := mem_stamp now actor fc (e :: rest) s.store.log.length x hx
          exact ⟨this.1, this.2.1, this.2.2, seq_stamp now actor fc _ _ x hx⟩

theorem decideFresh_conns (g : Game S C E) (s : Server S E) (now cid actor : Nat)
    (fc : Bool) (payload : C) :
    (decideFresh g s now cid actor fc payload).1.conns = s.conns := by
  unfold decideFresh
  by_cases ha : g.authorized actor payload = false
  · simp [ha, record]
  · simp only [ha, Bool.false_eq_true, ↓reduceIte]
    cases hh : g.handle s.state payload actor with
    | none => simp [record]
    | some evs => cases evs <;> simp [commit]

theorem cc_none (g : Game S C E) (s : Server S E) (now conn claimed cid ts : Nat)
    (payload : C) (hf : findConn s.conns conn = none) :
    clientCommand g s now conn claimed cid ts payload = (s, Reply.ignored) := by
  unfold clientCommand clientCommandG
  rw [hf]

theorem cc_gate (g : Game S C E) (s : Server S E) (now conn claimed cid ts : Nat)
    (payload : C) (c : Conn) (hf : findConn s.conns conn = some c)
    (hg : clientGate true claimed c.actor cid = true) :
    clientCommand g s now conn claimed cid ts payload = (s, Reply.ignored) := by
  unfold clientCommand clientCommandG
  rw [hf]
  simp only [hg, ↓reduceIte]

theorem cc_refused_presence (g : Game S C E) (s : Server S E)
    (now conn claimed cid ts : Nat) (payload : C) (c : Conn)
    (hf : findConn s.conns conn = some c)
    (hg : clientGate true claimed c.actor cid = false) (hp : c.view = View.presence) :
    clientCommand g s now conn claimed cid ts payload = (s, Reply.refused) := by
  unfold clientCommand clientCommandG
  rw [hf]
  simp only [hg, Bool.false_eq_true, ↓reduceIte, hp]

theorem cc_refused (g : Game S C E) (s : Server S E) (now conn claimed cid ts : Nat)
    (payload : C) (c : Conn) (hf : findConn s.conns conn = some c)
    (hg : clientGate true claimed c.actor cid = false) (hw : canWrite s.conns c = false)
    (hd : s.store.dedup cid = none) :
    clientCommand g s now conn claimed cid ts payload = (s, Reply.refused) := by
  by_cases hp : c.view = View.presence
  · exact cc_refused_presence g s now conn claimed cid ts payload c hf hg hp
  · unfold clientCommand clientCommandG
    rw [hf]
    simp only [hg, Bool.false_eq_true, ↓reduceIte, hp, hd, hw]

theorem cc_replay_decided (g : Game S C E) (s : Server S E)
    (now conn claimed cid ts : Nat) (payload : C) (c : Conn) (o : Outcome E)
    (hf : findConn s.conns conn = some c)
    (hg : clientGate true claimed c.actor cid = false) (hp : c.view ≠ View.presence)
    (hd : s.store.dedup cid = some o) :
    clientCommand g s now conn claimed cid ts payload = (s, Reply.replay o) := by
  unfold clientCommand clientCommandG
  rw [hf]
  simp only [hg, Bool.false_eq_true, ↓reduceIte, hp, hd]

theorem canWrite_not_presence (cs : List Conn) (c : Conn) (hw : canWrite cs c = true) :
    c.view ≠ View.presence := by
  intro hp
  simp [canWrite, hp] at hw

theorem cc_replay (g : Game S C E) (s : Server S E) (now conn claimed cid ts : Nat)
    (payload : C) (c : Conn) (o : Outcome E) (hf : findConn s.conns conn = some c)
    (hg : clientGate true claimed c.actor cid = false) (hw : canWrite s.conns c = true)
    (hd : s.store.dedup cid = some o) :
    clientCommand g s now conn claimed cid ts payload = (s, Reply.replay o) :=
  cc_replay_decided g s now conn claimed cid ts payload c o hf hg
    (canWrite_not_presence s.conns c hw) hd

theorem cc_fresh (g : Game S C E) (s : Server S E) (now conn claimed cid ts : Nat)
    (payload : C) (c : Conn) (hf : findConn s.conns conn = some c)
    (hg : clientGate true claimed c.actor cid = false) (hw : canWrite s.conns c = true)
    (hd : s.store.dedup cid = none) :
    clientCommand g s now conn claimed cid ts payload =
      decideFresh g s now cid c.actor true payload := by
  have hp := canWrite_not_presence s.conns c hw
  unfold clientCommand clientCommandG
  rw [hf]
  simp only [hg, Bool.false_eq_true, ↓reduceIte, hp, hd, hw]
  simp

theorem cc_cases (g : Game S C E) (s : Server S E) (now conn claimed cid ts : Nat)
    (payload : C) :
    clientCommand g s now conn claimed cid ts payload = (s, Reply.ignored) ∨
    clientCommand g s now conn claimed cid ts payload = (s, Reply.refused) ∨
    (∃ o, clientCommand g s now conn claimed cid ts payload = (s, Reply.replay o)) ∨
    ∃ c, findConn s.conns conn = some c ∧ clientGate true claimed c.actor cid = false ∧
      canWrite s.conns c = true ∧ s.store.dedup cid = none ∧
      clientCommand g s now conn claimed cid ts payload =
        decideFresh g s now cid c.actor true payload := by
  obtain ⟨r, hf⟩ : ∃ r, findConn s.conns conn = r := ⟨_, rfl⟩
  cases r with
  | none => exact Or.inl (cc_none g s now conn claimed cid ts payload hf)
  | some c =>
    by_cases hg : clientGate true claimed c.actor cid = true
    · exact Or.inl (cc_gate g s now conn claimed cid ts payload c hf hg)
    · have hg' : clientGate true claimed c.actor cid = false := by simpa using hg
      by_cases hp : c.view = View.presence
      · exact Or.inr (Or.inl
          (cc_refused_presence g s now conn claimed cid ts payload c hf hg' hp))
      · obtain ⟨d, hd⟩ : ∃ d, s.store.dedup cid = d := ⟨_, rfl⟩
        cases d with
        | some o =>
          exact Or.inr (Or.inr (Or.inl
            ⟨o, cc_replay_decided g s now conn claimed cid ts payload c o hf hg' hp hd⟩))
        | none =>
          by_cases hw : canWrite s.conns c = false
          · exact Or.inr (Or.inl
              (cc_refused g s now conn claimed cid ts payload c hf hg' hw hd))
          · have hw' : canWrite s.conns c = true := by simpa using hw
            exact Or.inr (Or.inr (Or.inr ⟨c, hf, hg', hw', hd,
              cc_fresh g s now conn claimed cid ts payload c hf hg' hw' hd⟩))

theorem client_commit_characterisation (g : Game S C E) (s : Server S E)
    (now conn claimed cid ts : Nat) (payload : C) (es : List (Entry E))
    (h : (clientCommand g s now conn claimed cid ts payload).2 = Reply.committed es) :
    ∃ c, findConn s.conns conn = some c ∧ c ∈ s.conns ∧ claimed = c.actor ∧
      isClientId cid = true ∧ canWrite s.conns c = true ∧ s.store.dedup cid = none ∧
      (clientCommand g s now conn claimed cid ts payload).1.store.log = s.store.log ++ es ∧
      es ≠ [] ∧
      ∀ x ∈ es, x.actor = c.actor ∧ x.ts = now ∧ x.fromConn = true ∧
        s.store.log.length < x.seq := by
  rcases cc_cases g s now conn claimed cid ts payload with h0 | h0 | ⟨o, h0⟩ | ⟨c, hf, hg, hw, hd, h0⟩
  · rw [h0] at h; simp at h
  · rw [h0] at h; simp at h
  · rw [h0] at h; simp at h
  · rw [h0] at h
    obtain ⟨hcl, hid⟩ := gate_open _ _ _ hg
    obtain ⟨hl, _, hne, hx⟩ := decideFresh_committed g s now cid c.actor true payload es hd h
    refine ⟨c, hf, findConn_mem hf, hcl, hid, hw, hd, ?_, hne, hx⟩
    rw [h0]; exact hl

theorem commit_actor_trusted (g : Game S C E) (s : Server S E) (now conn claimed cid ts : Nat)
    (payload : C) (es : List (Entry E))
    (h : (clientCommand g s now conn claimed cid ts payload).2 = Reply.committed es) :
    ∀ x ∈ es, ∃ c ∈ s.conns, c.id = conn ∧ x.actor = c.actor ∧ x.ts = now ∧
      x.fromConn = true := by
  obtain ⟨c, hf, hm, _, _, _, _, _, _, hx⟩ :=
    client_commit_characterisation g s now conn claimed cid ts payload es h
  intro x hxm
  have hid : c.id = conn := by
    have := List.find?_some hf
    simpa using this
  exact ⟨c, hm, hid, (hx x hxm).1, (hx x hxm).2.1, (hx x hxm).2.2.1⟩

theorem commit_actor_is_registered_unreserved (g : Game S C E) (s : Server S E)
    (now conn claimed cid ts : Nat) (payload : C) (es : List (Entry E)) (hi : Inv g s)
    (h : (clientCommand g s now conn claimed cid ts payload).2 = Reply.committed es) :
    ∀ x ∈ es, reservedActor x.actor = false := by
  intro x hx
  obtain ⟨c, hm, _, hact, _⟩ := commit_actor_trusted g s now conn claimed cid ts payload es h x hx
  rw [hact]
  exact hi.connsClean c hm

theorem frame_timestamp_ignored (g : Game S C E) (s : Server S E)
    (now conn claimed cid t1 t2 : Nat) (payload : C) :
    clientCommand g s now conn claimed cid t1 payload =
      clientCommand g s now conn claimed cid t2 payload := rfl

theorem committed_timestamp_is_server_clock (g : Game S C E) (s : Server S E)
    (now conn claimed cid ts : Nat) (payload : C) (es : List (Entry E))
    (h : (clientCommand g s now conn claimed cid ts payload).2 = Reply.committed es) :
    ∀ x ∈ es, x.ts = now := by
  obtain ⟨c, _, _, _, _, _, _, _, _, hx⟩ :=
    client_commit_characterisation g s now conn claimed cid ts payload es h
  exact fun x hxm => (hx x hxm).2.1

theorem frame_identity_must_match_connection (g : Game S C E) (s : Server S E)
    (now conn claimed cid ts : Nat) (payload : C) (c : Conn)
    (hf : findConn s.conns conn = some c) (hne : claimed ≠ c.actor) :
    (clientCommand g s now conn claimed cid ts payload).1 = s := by
  have hg : clientGate true claimed c.actor cid = true := by simp [clientGate, hne]
  rw [cc_gate g s now conn claimed cid ts payload c hf hg]

theorem non_writer_cannot_extend (g : Game S C E) (s : Server S E)
    (now conn claimed cid ts : Nat) (payload : C) (c : Conn)
    (hf : findConn s.conns conn = some c) (hw : canWrite s.conns c = false) :
    (clientCommand g s now conn claimed cid ts payload).1 = s := by
  by_cases hg : clientGate true claimed c.actor cid = true
  · rw [cc_gate g s now conn claimed cid ts payload c hf hg]
  · have hg' : clientGate true claimed c.actor cid = false := by simpa using hg
    by_cases hp : c.view = View.presence
    · rw [cc_refused_presence g s now conn claimed cid ts payload c hf hg' hp]
    · cases hd : s.store.dedup cid with
      | none => rw [cc_refused g s now conn claimed cid ts payload c hf hg' hw hd]
      | some o => rw [cc_replay_decided g s now conn claimed cid ts payload c o hf hg' hp hd]

theorem unknown_connection_cannot_extend (g : Game S C E) (s : Server S E)
    (now conn claimed cid ts : Nat) (payload : C) (hf : findConn s.conns conn = none) :
    (clientCommand g s now conn claimed cid ts payload).1 = s := by
  rw [cc_none g s now conn claimed cid ts payload hf]

theorem decided_command_replayed_while_authority_away (g : Game S C E) (s : Server S E)
    (now conn claimed cid ts : Nat) (payload : C) (c : Conn) (o : Outcome E)
    (hf : findConn s.conns conn = some c) (hg : clientGate true claimed c.actor cid = false)
    (hv : c.view = View.dependent ∨ c.view = View.dependentRead)
    (hd : s.store.dedup cid = some o) :
    clientCommand g s now conn claimed cid ts payload = (s, Reply.replay o) := by
  refine cc_replay_decided g s now conn claimed cid ts payload c o hf hg ?_ hd
  rcases hv with hv | hv <;> simp [hv]

theorem presence_connection_never_writes (cs : List Conn) (c : Conn)
    (h : c.view = View.presence) : canWrite cs c = false := by
  simp [canWrite, h]

theorem dependent_connection_needs_authority (cs : List Conn) (c : Conn)
    (h : c.view = View.dependent ∨ c.view = View.dependentRead)
    (hw : canWrite cs c = true) : hasAuthority cs = true := by
  rcases h with h | h <;> simpa [canWrite, h] using hw

theorem refusal_quiet (g : Game S C E) (s : Server S E) (now conn claimed cid ts : Nat)
    (payload : C)
    (h : (clientCommand g s now conn claimed cid ts payload).2.isCommitted = false) :
    Quiet s (clientCommand g s now conn claimed cid ts payload).1 := by
  rcases cc_cases g s now conn claimed cid ts payload with h0 | h0 | ⟨o, h0⟩ | ⟨c, hf, hg, hw, hd, h0⟩
  · rw [h0]; exact quiet_refl s
  · rw [h0]; exact quiet_refl s
  · rw [h0]; exact quiet_refl s
  · rw [h0] at h ⊢
    exact decideFresh_quiet g s now cid c.actor true payload hd h

theorem log_grows_only_for_writers (g : Game S C E) (s : Server S E)
    (now conn claimed cid ts : Nat) (payload : C)
    (h : (clientCommand g s now conn claimed cid ts payload).1.store.log ≠ s.store.log) :
    ∃ c, findConn s.conns conn = some c ∧ canWrite s.conns c = true ∧
      (c.view = View.presence → False) ∧
      ((c.view = View.dependent ∨ c.view = View.dependentRead) →
        hasAuthority s.conns = true) := by
  cases hr : (clientCommand g s now conn claimed cid ts payload).2 with
  | committed es =>
    obtain ⟨c, hf, _, _, _, hw, _⟩ :=
      client_commit_characterisation g s now conn claimed cid ts payload es hr
    refine ⟨c, hf, hw, ?_, ?_⟩
    · intro hp; simp [presence_connection_never_writes s.conns c hp] at hw
    · exact fun hd => dependent_connection_needs_authority s.conns c hd hw
  | replay o =>
    exact absurd (refusal_quiet g s now conn claimed cid ts payload (by rw [hr]; rfl)).1 h
  | rejected code =>
    exact absurd (refusal_quiet g s now conn claimed cid ts payload (by rw [hr]; rfl)).1 h
  | refused =>
    exact absurd (refusal_quiet g s now conn claimed cid ts payload (by rw [hr]; rfl)).1 h
  | ignored =>
    exact absurd (refusal_quiet g s now conn claimed cid ts payload (by rw [hr]; rfl)).1 h

theorem client_entries_never_reserved (g : Game S C E) (s : Server S E) (h : Inv g s) :
    ∀ e ∈ s.store.log, e.fromConn = true → reservedActor e.actor = false :=
  h.connEntries

theorem reserved_actor_never_registered (s : Server S E) (c : Conn)
    (h : reservedActor c.actor = true) : register s c = s := by
  unfold register
  simp [registerGate, h]

theorem registered_connections_are_unreserved (g : Game S C E) (s : Server S E) (h : Inv g s) :
    ∀ c ∈ s.conns, reservedActor c.actor = false :=
  h.connsClean

end roomproofs
