import roomproofs.kernel

namespace roomproofs

variable {S C E : Type}

theorem contigB_append (a : Nat) :
    ∀ (l1 l2 : List (Entry E)), contigB a l1 = true →
      contigB (a + l1.length) l2 = true → contigB a (l1 ++ l2) = true
  | [], l2, _, h2 => by simpa [contigB] using h2
  | e :: es, l2, h1, h2 => by
    simp only [contigB, Bool.and_eq_true, decide_eq_true_eq, List.cons_append] at h1 ⊢
    refine ⟨h1.1, ?_⟩
    have shift : a + (es.length + 1) = a + 1 + es.length := by omega
    exact contigB_append (a + 1) es l2 h1.2 (by simpa [List.length_cons, shift] using h2)

theorem contigB_stamp (now actor : Nat) (fc : Bool) :
    ∀ (evs : List E) (base : Nat), contigB base (stamp now actor fc base evs) = true
  | [], _ => by simp [stamp, contigB]
  | e :: es, base => by
    simp [stamp, contigB, contigB_stamp now actor fc es (base + 1)]

theorem length_stamp (now actor : Nat) (fc : Bool) :
    ∀ (evs : List E) (base : Nat), (stamp now actor fc base evs).length = evs.length
  | [], _ => by simp [stamp]
  | e :: es, base => by simp [stamp, length_stamp now actor fc es (base + 1)]

theorem events_stamp (now actor : Nat) (fc : Bool) :
    ∀ (evs : List E) (base : Nat), events (stamp now actor fc base evs) = evs
  | [], _ => by simp [stamp, events]
  | e :: es, base => by
    simp [stamp, events] at *
    exact events_stamp now actor fc es (base + 1)

theorem mem_stamp (now actor : Nat) (fc : Bool) :
    ∀ (evs : List E) (base : Nat) (x : Entry E), x ∈ stamp now actor fc base evs →
      x.actor = actor ∧ x.ts = now ∧ x.fromConn = fc
  | [], _, x, h => by simp [stamp] at h
  | e :: es, base, x, h => by
    simp only [stamp, List.mem_cons] at h
    rcases h with h | h
    · subst h; exact ⟨rfl, rfl, rfl⟩
    · exact mem_stamp now actor fc es (base + 1) x h

theorem seq_stamp (now actor : Nat) (fc : Bool) :
    ∀ (evs : List E) (base : Nat) (x : Entry E), x ∈ stamp now actor fc base evs →
      base < x.seq
  | [], _, x, h => by simp [stamp] at h
  | e :: es, base, x, h => by
    simp only [stamp, List.mem_cons] at h
    rcases h with h | h
    · subst h; simp
    · have := seq_stamp now actor fc es (base + 1) x h
      omega

structure Inv (g : Game S C E) (s : Server S E) : Prop where
  contig : Contig 0 s.store.log
  fold : s.state = (events s.store.log).foldl g.reduce g.initial
  dedupInLog : ∀ id es, s.store.dedup id = some (Outcome.committed es) →
    ∀ e ∈ es, e ∈ s.store.log
  connsClean : ∀ c ∈ s.conns, reservedActor c.actor = false
  connEntries : ∀ e ∈ s.store.log, e.fromConn = true → reservedActor e.actor = false
  mintFresh : ∀ k, isMintId k = true → (s.store.dedup k).isSome = true →
    k < mintId s.store.log.length

theorem inv_init (g : Game S C E) : Inv g (Server.init g) :=
  { contig := by simp [Server.init, Contig, contigB]
    fold := by simp [Server.init, events]
    dedupInLog := by intro id es h; simp [Server.init] at h
    connsClean := by intro c h; simp [Server.init] at h
    connEntries := by intro e h; simp [Server.init] at h
    mintFresh := by intro k _ h; simp [Server.init] at h }

theorem commit_inv (g : Game S C E) (s : Server S E) (now cid actor : Nat) (fc : Bool)
    (evs : List E) (h : Inv g s) (fresh : s.store.dedup cid = none)
    (actorOk : fc = true → reservedActor actor = false)
    (mintOk : isMintId cid = true → cid < mintId (s.store.log.length + evs.length)) :
    Inv g (commit g s now cid actor fc evs) := by
  have hstore : (commit g s now cid actor fc evs).store =
      ⟨s.store.log ++ stamp now actor fc s.store.log.length evs,
        setOutcome s.store.dedup cid
          (Outcome.committed (stamp now actor fc s.store.log.length evs))⟩ := by
    simp [commit, storageCommit, fresh]
  refine ⟨?_, ?_, ?_, ?_, ?_, ?_⟩
  · rw [hstore]
    exact contigB_append 0 _ _ h.contig (by simpa using contigB_stamp now actor fc evs s.store.log.length)
  · have hlog : (commit g s now cid actor fc evs).store.log =
        s.store.log ++ stamp now actor fc s.store.log.length evs := by rw [hstore]
    show evs.foldl g.reduce s.state =
      (events (commit g s now cid actor fc evs).store.log).foldl g.reduce g.initial
    rw [hlog]
    have es := events_stamp now actor fc evs s.store.log.length
    have e1 : events (s.store.log ++ stamp now actor fc s.store.log.length evs) =
        events s.store.log ++ evs := by
      simp only [events] at es ⊢
      simp [List.map_append, es]
    rw [e1, List.foldl_append, ← h.fold]
  · intro id es hid x hx
    rw [hstore] at hid ⊢
    simp only [setOutcome] at hid
    simp only [List.mem_append]
    split at hid
    · injection hid with hid; injection hid with hid; subst hid; exact Or.inr hx
    · exact Or.inl (h.dedupInLog id es hid x hx)
  · exact h.connsClean
  · intro x hx hfc
    rw [hstore] at hx
    simp only [List.mem_append] at hx
    rcases hx with hx | hx
    · exact h.connEntries x hx hfc
    · obtain ⟨ha, _, hf⟩ := mem_stamp now actor fc evs _ x hx
      rw [ha]; exact actorOk (hf ▸ hfc)
  · intro k hk hs
    rw [hstore] at hs ⊢
    simp only [setOutcome, List.length_append, length_stamp] at hs ⊢
    split at hs
    · rename_i hkc; subst hkc; exact mintOk hk
    · have := h.mintFresh k hk hs
      simp only [mintId] at this ⊢
      omega

theorem record_inv (g : Game S C E) (s : Server S E) (cid code : Nat) (h : Inv g s)
    (notMint : isMintId cid = false) : Inv g (record s cid code) := by
  refine ⟨h.contig, h.fold, ?_, h.connsClean, h.connEntries, ?_⟩
  · intro id es hid
    simp only [record, setOutcome] at hid
    split at hid
    · simp at hid
    · exact h.dedupInLog id es hid
  · intro k hk hs
    simp only [record, setOutcome] at hs
    split at hs
    · rename_i hkc; subst hkc; rw [notMint] at hk; simp at hk
    · exact h.mintFresh k hk hs

theorem decideFresh_inv (g : Game S C E) (s : Server S E) (now cid actor : Nat) (fc : Bool)
    (payload : C) (h : Inv g s) (fresh : s.store.dedup cid = none)
    (actorOk : fc = true → reservedActor actor = false) (notMint : isMintId cid = false) :
    Inv g (decideFresh g s now cid actor fc payload).1 := by
  unfold decideFresh
  by_cases ha : g.authorized actor payload = false
  · simp [ha]; exact record_inv g s cid 1 h notMint
  · simp [ha]
    cases hh : g.handle s.state payload actor with
    | none => simp only []; exact record_inv g s cid 2 h notMint
    | some evs =>
      cases evs with
      | nil => simpa using h
      | cons e es =>
        simp only []
        exact commit_inv g s now cid actor fc _ h fresh actorOk (by simp [notMint])

theorem findConn_mem {cs : List Conn} {id : Nat} {c : Conn} (h : findConn cs id = some c) :
    c ∈ cs := List.mem_of_find?_eq_some h

theorem client_not_mint (n : Nat) (h : isClientId n = true) : isMintId n = false := by
  simp only [isClientId, isMintId, decide_eq_true_eq, decide_eq_false_iff_not] at *
  omega

theorem trusted_not_mint (n : Nat) (h : isTrustedId n = true) : isMintId n = false := by
  simp only [isTrustedId, isMintId, decide_eq_true_eq, decide_eq_false_iff_not] at *
  omega

theorem gate_open (claimed actor cid : Nat) (h : clientGate true claimed actor cid = false) :
    claimed = actor ∧ isClientId cid = true := by
  simpa [clientGate] using h

theorem clientCommand_inv (g : Game S C E) (s : Server S E)
    (now conn claimed cid ts : Nat) (payload : C) (h : Inv g s) :
    Inv g (clientCommand g s now conn claimed cid ts payload).1 := by
  unfold clientCommand clientCommandG
  cases hf : findConn s.conns conn with
  | none => exact h
  | some c =>
    simp only []
    by_cases hg : clientGate true claimed c.actor cid = true
    · simp only [hg, ↓reduceIte]; exact h
    · have hg' : clientGate true claimed c.actor cid = false := by simpa using hg
      obtain ⟨_, hcl⟩ := gate_open _ _ _ hg'
      simp only [hg, Bool.false_eq_true, ↓reduceIte]
      by_cases hp : c.view = View.presence
      · simp only [hp, ↓reduceIte]; exact h
      · simp only [hp, ↓reduceIte]
        cases hd : s.store.dedup cid with
        | some o => exact h
        | none =>
          simp only []
          by_cases hw : canWrite s.conns c = false
          · simp only [hw, ↓reduceIte]; exact h
          · simp only [hw, Bool.false_eq_true, ↓reduceIte]
            exact decideFresh_inv g s now cid c.actor true payload h hd
              (fun _ => h.connsClean c (findConn_mem hf)) (client_not_mint cid hcl)

theorem injectCommand_inv (g : Game S C E) (s : Server S E) (now identity cid : Nat)
    (payload : C) (h : Inv g s) : Inv g (injectCommand g s now identity cid payload).1 := by
  unfold injectCommand
  by_cases ht : isTrustedId cid = false
  · simpa [ht] using h
  · have htt : isTrustedId cid = true := by simpa using ht
    cases hd : s.store.dedup cid with
    | some o => simpa [ht, hd] using h
    | none =>
      simp only [ht, hd, if_false]
      exact decideFresh_inv g s now cid identity false payload h hd (by simp)
        (trusted_not_mint cid htt)

theorem mintCommand_inv (g : Game S C E) (s : Server S E) (now : Nat) (available : Bool)
    (h : Inv g s) : Inv g (mintCommand g s now available) := by
  unfold mintCommand mintCommandG
  cases hh : g.availability s.state available now with
  | none => simpa using h
  | some evs =>
    cases evs with
    | nil => simpa using h
    | cons e es =>
      by_cases hc : (s.store.dedup (mintId s.store.log.length)).isSome = true
      · simpa [hc] using h
      · have hn : s.store.dedup (mintId s.store.log.length) = none := by simpa using hc
        simp only [hc, and_false, if_false]
        refine commit_inv g s now _ serviceActor false _ h hn (by simp) ?_
        intro _
        simp only [mintId, List.length_cons]
        omega

theorem register_inv (g : Game S C E) (s : Server S E) (c : Conn) (h : Inv g s) :
    Inv g (register s c) := by
  unfold register
  by_cases hr : registerGate s c = true
  · simp only [hr, ↓reduceIte]; exact h
  · have hc : reservedActor c.actor = false := by
      simp only [registerGate, Bool.or_eq_true, not_or] at hr
      simpa using hr.1
    simp only [hr, Bool.false_eq_true, ↓reduceIte]
    refine ⟨h.contig, h.fold, h.dedupInLog, ?_, h.connEntries, h.mintFresh⟩
    intro d hd
    simp only [List.mem_cons] at hd
    rcases hd with hd | hd
    · subst hd; exact hc
    · exact h.connsClean d hd

theorem unregister_inv (g : Game S C E) (s : Server S E) (id : Nat) (h : Inv g s) :
    Inv g (unregister s id) := by
  refine ⟨h.contig, h.fold, h.dedupInLog, ?_, h.connEntries, h.mintFresh⟩
  intro c hc
  exact h.connsClean c ((List.mem_filter.mp hc).1)

theorem restart_inv (g : Game S C E) (s : Server S E) (h : Inv g s) :
    Inv g (restart g s) :=
  ⟨h.contig, rfl, h.dedupInLog, h.connsClean, h.connEntries, h.mintFresh⟩

theorem apply_inv (g : Game S C E) (s : Server S E) (a : Action C) (h : Inv g s) :
    Inv g (apply g s a) := by
  cases a with
  | client now conn claimed cid ts payload => exact clientCommand_inv g s now conn claimed cid ts payload h
  | inject now identity cid payload => exact injectCommand_inv g s now identity cid payload h
  | mint now available => exact mintCommand_inv g s now available h
  | register c => exact register_inv g s c h
  | unregister id => exact unregister_inv g s id h
  | restart => exact restart_inv g s h

theorem run_preserves (g : Game S C E) :
    ∀ (acts : List (Action C)) (s : Server S E), Inv g s → Inv g (run g s acts)
  | [], _, h => h
  | a :: as, s, h => run_preserves g as (apply g s a) (apply_inv g s a h)

theorem reachable_inv (g : Game S C E) (acts : List (Action C)) :
    Inv g (run g (Server.init g) acts) :=
  run_preserves g acts _ (inv_init g)

theorem contig_seq_index :
    ∀ (l : List (Entry E)) (a : Nat), Contig a l →
      ∀ (i : Nat) (h : i < l.length), (l[i]'h).seq = a + i + 1
  | [], _, _, _, h => by simp at h
  | e :: es, a, hc, 0, _ => by
    simp only [Contig, contigB, Bool.and_eq_true, decide_eq_true_eq] at hc
    simpa using hc.1
  | e :: es, a, hc, i + 1, h => by
    simp only [Contig, contigB, Bool.and_eq_true, decide_eq_true_eq] at hc
    have := contig_seq_index es (a + 1) hc.2 i (by simpa using h)
    simp only [List.getElem_cons_succ]
    omega

theorem reachable_log_contiguous (g : Game S C E) (acts : List (Action C)) :
    Contig 0 (run g (Server.init g) acts).store.log :=
  (reachable_inv g acts).contig

theorem reachable_seq_is_position (g : Game S C E) (acts : List (Action C)) :
    ∀ (i : Nat) (h : i < (run g (Server.init g) acts).store.log.length),
      ((run g (Server.init g) acts).store.log[i]'h).seq = i + 1 := by
  intro i h
  have := contig_seq_index _ 0 (reachable_log_contiguous g acts) i h
  omega

theorem reachable_state_is_fold_of_log (g : Game S C E) (acts : List (Action C)) :
    (run g (Server.init g) acts).state =
      (events (run g (Server.init g) acts).store.log).foldl g.reduce g.initial :=
  (reachable_inv g acts).fold

end roomproofs
