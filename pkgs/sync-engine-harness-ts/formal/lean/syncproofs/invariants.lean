import syncproofs.system

namespace syncproofs

theorem noloss_old {s s' : Sys} {a : Act} (h : Step s a s') (hi : Inv s) (c id : Nat)
    (hold : (c, id) ∈ s.saved) :
    id ∈ (s'.cl c).queue.map (·.id) ∨ (s'.cl c).held id ≠ none ∨ (c, id) ∈ s'.forgotten := by
  rcases hi.noloss c id hold with hq | hh | hf
  · obtain ⟨m, hm, rfl⟩ := List.mem_map.mp hq
    rcases step_queue_removal h c m hm with h1 | h2 | h3
    · exact Or.inl (List.mem_map.mpr ⟨m, h1, rfl⟩)
    · exact Or.inr (Or.inl h2)
    · exact Or.inr (Or.inr h3)
  · exact Or.inr (Or.inl (step_held_mono h c id hh))
  · exact Or.inr (Or.inr (step_forgotten_mono h _ hf))

theorem held_sound_step {s s' : Sys} {a : Act} (h : Step s a s') (hi : Inv s) (c id : Nat)
    (v : Verdict) (hh : (s'.cl c).held id = some v) : s'.srv.verdict id = some v := by
  cases h with
  | @recv c0 id0 v0 vs hm hv hauth =>
    by_cases hc : c = c0
    · subst hc
      simp only [upd_same, resolve] at hh
      split at hh
      · simp only [setV] at hh
        by_cases e : id = id0
        · simp [e] at hh
          have := hi.resp c vs hm (id0, v0) hv
          simpa [e, hh] using this
        · simp [e] at hh
          exact hi.held c id v hh
      · exact hi.held c id v hh
    · simp [upd_other _ _ _ _ hc] at hh
      exact hi.held c id v hh
  | handle hm => exact handle_stable _ _ _ _ _ (hi.held c id v hh)
  | @save c0 m0 _ _ =>
    by_cases hc : c = c0
    · subst hc; exact hi.held c id v (by simpa [upd_same] using hh)
    · exact hi.held c id v (by simpa [upd_other _ _ _ _ hc] using hh)
  | @merge c0 ck S _ =>
    by_cases hc : c = c0
    · subst hc
      simp only [upd_same] at hh
      by_cases f : isFresh (s.cl c).ckpt ck = true
      · exact hi.held c id v (by simpa [mergeSnap, f] using hh)
      · have f' : isFresh (s.cl c).ckpt ck = false := by simpa using f
        exact hi.held c id v (by simpa [merge_stale_identity _ _ _ f'] using hh)
    · exact hi.held c id v (by simpa [upd_other _ _ _ _ hc] using hh)
  | @crash c0 =>
    by_cases hc : c = c0
    · subst hc; exact hi.held c id v (by simpa [upd_same] using hh)
    · exact hi.held c id v (by simpa [upd_other _ _ _ _ hc] using hh)
  | @restart c0 =>
    by_cases hc : c = c0
    · subst hc; exact hi.held c id v (by simpa [upd_same] using hh)
    · exact hi.held c id v (by simpa [upd_other _ _ _ _ hc] using hh)
  | @authExpire c0 _ =>
    by_cases hc : c = c0
    · subst hc; exact hi.held c id v (by simpa [upd_same] using hh)
    · exact hi.held c id v (by simpa [upd_other _ _ _ _ hc] using hh)
  | @authRefresh c0 _ =>
    by_cases hc : c = c0
    · subst hc; exact hi.held c id v (by simpa [upd_same] using hh)
    · exact hi.held c id v (by simpa [upd_other _ _ _ _ hc] using hh)
  | @signIn c0 _ =>
    by_cases hc : c = c0
    · subst hc; exact hi.held c id v (by simpa [upd_same] using hh)
    · exact hi.held c id v (by simpa [upd_other _ _ _ _ hc] using hh)
  | @upgrade c0 v0 =>
    by_cases hc : c = c0
    · subst hc; exact hi.held c id v (by simpa [upd_same] using hh)
    · exact hi.held c id v (by simpa [upd_other _ _ _ _ hc] using hh)
  | @authRevoke c0 =>
    by_cases hc : c = c0
    · subst hc; exact hi.held c id v (by simpa [upd_same] using hh)
    · exact hi.held c id v (by simpa [upd_other _ _ _ _ hc] using hh)
  | _ => exact hi.held c id v hh

theorem resp_step {s s' : Sys} {a : Act} (h : Step s a s') (hi : Inv s) (c : Nat)
    (vs : List (Nat × Verdict)) (hmem : Msg.resp c (Reply.verdicts vs) ∈ s'.net) :
    ∀ p ∈ vs, s'.srv.verdict p.1 = some p.2 := by
  intro p hp
  cases h with
  | @handle c0 ver ms hm =>
    simp only [List.mem_cons] at hmem
    rcases hmem with e | e
    · injection e with h1 h2
      exact handle_sound _ _ _ vs h2.symm p hp
    · exact handle_stable _ _ _ _ _ (hi.resp c vs e p hp)
  | drop hsub => exact hi.resp c vs (hsub _ hmem) p hp
  | send hauth hsess =>
    simp only [List.mem_cons] at hmem
    rcases hmem with e | e
    · cases e
    · exact hi.resp c vs e p hp
  | snapshot =>
    simp only [List.mem_cons] at hmem
    rcases hmem with e | e
    · cases e
    · exact hi.resp c vs e p hp
  | _ => exact hi.resp c vs hmem p hp

theorem inv_step {s s' : Sys} {a : Act} (h : Step s a s') (hi : Inv s) : Inv s' where
  srv := step_srv_inv h hi.srv
  resp := fun c vs hmem => resp_step h hi c vs hmem
  held := fun c id v hh => held_sound_step h hi c id v hh
  noloss := by
    intro c id hs'
    by_cases hold : (c, id) ∈ s.saved
    · exact noloss_old h hi c id hold
    · cases h with
      | @save c0 m0 hcap hauth =>
        simp only [List.mem_cons] at hs'
        rcases hs' with e | e
        · injection e with h1 h2
          subst h1; subst h2
          left
          simp [upd_same]
        · exact absurd e hold
      | _ => exact absurd hs' hold

/-- Composition: every finite sequence of valid steps preserves the whole invariant bundle
(SYNC-01, -02, -03 and the client-belief soundness). Time does not appear, so the length
of the sequence is the only measure of how long clients were disconnected. -/
theorem inv_run {s s' : Sys} {acts : List Act} (hi : Inv s) (r : Run s acts s') : Inv s' := by
  induction r with
  | nil => exact hi
  | cons hs _ ih => exact ih (inv_step hs hi)

theorem reachable_inv (cap : Nat) (acc : Nat → Bool) {s : Sys}
    (h : Reachable (Sys.init cap acc) s) : Inv s := by
  obtain ⟨acts, r⟩ := h
  exact inv_run (init_inv cap acc) r

/-- SYNC-01: no silent loss. In every reachable state, every mutation the client
acknowledged as locally saved is still queued, or its server verdict has been durably
received, or it was discarded by the specified revocation exit. -/
theorem no_silent_loss (cap : Nat) (acc : Nat → Bool) {s : Sys}
    (h : Reachable (Sys.init cap acc) s) (c id : Nat) (hs : (c, id) ∈ s.saved) :
    id ∈ (s.cl c).queue.map (·.id) ∨ (s.cl c).held id ≠ none ∨ (c, id) ∈ s.forgotten :=
  (reachable_inv cap acc h).noloss c id hs

/-- SYNC-01: a client never believes a verdict the server has not recorded. -/
theorem client_belief_sound (cap : Nat) (acc : Nat → Bool) {s : Sys}
    (h : Reachable (Sys.init cap acc) s) (c id : Nat) (v : Verdict)
    (hh : (s.cl c).held id = some v) : s.srv.verdict id = some v :=
  (reachable_inv cap acc h).held c id v hh

/-- SYNC-02: at most once. In every reachable state, under arbitrary duplication,
reordering, loss and redelivery of requests, a mutation changed the database at most once. -/
theorem at_most_once_effect (cap : Nat) (acc : Nat → Bool) {s : Sys}
    (h : Reachable (Sys.init cap acc) s) (id : Nat) : s.srv.effects id ≤ 1 :=
  ((reachable_inv cap acc h).srv id).1

theorem run_verdict_stable {s s' : Sys} {acts : List Act} (r : Run s acts s') (id : Nat)
    (v : Verdict) (hv : s.srv.verdict id = some v) : s'.srv.verdict id = some v := by
  induction r with
  | nil => exact hv
  | cons hs _ ih => exact ih (step_verdict_stable hs id v hv)

/-- SYNC-03: a recorded verdict never changes over a run of any length. -/
theorem verdict_stable_over_run {s s' : Sys} {acts : List Act} (r : Run s acts s') (id : Nat)
    (v : Verdict) (hv : s.srv.verdict id = some v) : s'.srv.verdict id = some v :=
  run_verdict_stable r id v hv

theorem processBatch_all_recorded (ms : List Mutation) : ∀ (s : Server), ∀ m ∈ ms,
    ∃ v, (processBatch s ms).1.verdict m.id = some v := by
  induction ms with
  | nil => intro s m hm; cases hm
  | cons m0 ms ih =>
    intro s m hm
    simp only [processBatch]
    rcases List.mem_cons.mp hm with e | e
    · subst e
      exact ⟨_, processBatch_stable ms _ _ _ (process1_recorded s m)⟩
    · exact ih _ m e

theorem processBatch_recorded_noop (ms : List Mutation) : ∀ (s : Server),
    (∀ m ∈ ms, ∃ v, s.verdict m.id = some v) → (processBatch s ms).1 = s := by
  induction ms with
  | nil => intro s _; rfl
  | cons m ms ih =>
    intro s h
    obtain ⟨v, hv⟩ := h m (List.mem_cons_self ..)
    simp only [processBatch]
    rw [process1_duplicate s m v hv]
    exact ih s (fun m' hm' => h m' (List.mem_cons_of_mem _ hm'))

/-- SYNC-04: a request delivered again at any later time, after any number of
intervening steps, leaves the server database and effect counters unchanged. -/
theorem redelivery_harmless {s s1 s2 s3 : Sys} {c ver : Nat} {ms : List Mutation}
    {acts : List Act} (h1 : Step s (Act.handle c ver ms) s1) (hacc : s.srv.accepts ver = true)
    (r : Run s1 acts s2) (h2 : Step s2 (Act.handle c ver ms) s3)
    (hacc2 : s2.srv.accepts ver = true) :
    s3.srv.db = s2.srv.db ∧ s3.srv.effects = s2.srv.effects := by
  cases h1 with
  | handle hm =>
    cases h2 with
    | handle hm2 =>
      have hrec : ∀ m ∈ ms, ∃ v, s2.srv.verdict m.id = some v := by
        intro m hm'
        obtain ⟨v, hv⟩ := processBatch_all_recorded ms s.srv m hm'
        refine ⟨v, run_verdict_stable r m.id v ?_⟩
        simpa [handle, hacc] using hv
      have := processBatch_recorded_noop ms s2.srv hrec
      simp [handle, hacc2, this]

/-- SYNC-10: a request from a version the deployed server does not accept changes no
server state and no client state. -/
theorem unaccepted_version_noop {s s' : Sys} {c ver : Nat} {ms : List Mutation}
    (h : Step s (Act.handle c ver ms) s') (hv : s.srv.accepts ver = false) :
    s'.srv = s.srv ∧ s'.cl = s.cl := by
  cases h with
  | handle hm => simp [handle_unaccepted _ _ _ hv]

theorem unaccepted_version_reply {s s' : Sys} {c ver : Nat} {ms : List Mutation}
    (h : Step s (Act.handle c ver ms) s') (hv : s.srv.accepts ver = false) :
    Msg.resp c Reply.upgradeRequired ∈ s'.net := by
  cases h with
  | handle hm => simp [handle_unaccepted _ _ _ hv]

/-- SYNC-10: receiving `upgradeRequired` changes nothing, so the client's queue survives
until the person upgrades. -/
theorem upgrade_required_noop {s s' : Sys} {c : Nat}
    (h : Step s (Act.recvUpgrade c) s') : s' = s := by
  cases h; rfl

/-- SYNC-10: an application upgrade wipes only the cache, never the queue or verdicts. -/
theorem client_upgrade_keeps_work {s s' : Sys} {c ver : Nat}
    (h : Step s (Act.upgrade c ver) s') :
    (s'.cl c).queue = (s.cl c).queue ∧ (s'.cl c).held = (s.cl c).held ∧
      (s'.cl c).cache = DB.empty ∧ (s'.cl c).ckpt = none ∧ s'.srv = s.srv := by
  cases h; simp [upd_same]

/-- SYNC-11: credential expiry changes no queue, verdict or cache. -/
theorem auth_expiry_preserves_work {s s' : Sys} {c : Nat}
    (h : Step s (Act.authExpire c) s') :
    (s'.cl c).queue = (s.cl c).queue ∧ (s'.cl c).held = (s.cl c).held ∧
      (s'.cl c).cache = (s.cl c).cache ∧ (s'.cl c).ckpt = (s.cl c).ckpt ∧
      s'.srv = s.srv ∧ s'.forgotten = s.forgotten := by
  cases h; simp [upd_same]

/-- SYNC-11: while credentials are not valid, no verdict is applied and no queue entry
removed; saves still succeed (offline writes need no credentials). -/
theorem recv_requires_valid {s s' : Sys} {c id : Nat} {v : Verdict}
    (h : Step s (Act.recv c id v) s') : (s.cl c).auth = Auth.valid := by
  cases h with
  | recv hm hv hauth => exact hauth

theorem save_without_credentials {s : Sys} {c : Nat} {m : Mutation}
    (hexp : (s.cl c).auth = Auth.expired) (hcap : (s.cl c).queue.length < s.cap) :
    ∃ s', Step s (Act.save c m) s' := by
  exact ⟨_, Step.save hcap (by rw [hexp]; intro e; cases e)⟩

/-- SYNC-05: a crash changes no durable client state. -/
theorem crash_durable {s s' : Sys} {c : Nat} (h : Step s (Act.crash c) s') :
    (s'.cl c).queue = (s.cl c).queue ∧ (s'.cl c).held = (s.cl c).held ∧
      (s'.cl c).cache = (s.cl c).cache ∧ (s'.cl c).ckpt = (s.cl c).ckpt ∧
      (s'.cl c).auth = (s.cl c).auth ∧ s'.srv = s.srv := by
  cases h; simp [upd_same]

/-- SYNC-05: a save refused for lack of capacity changes nothing at all. -/
theorem refused_save_unchanged {s s' : Sys} {c : Nat} {m : Mutation}
    (h : Step s (Act.saveRefused c m) s') : s' = s := by
  cases h; rfl

/-- SYNC-05: an accepted save is durable at once: the mutation is queued and recorded as
saved in the same step. -/
theorem save_queues {s s' : Sys} {c : Nat} {m : Mutation} (h : Step s (Act.save c m) s') :
    m ∈ (s'.cl c).queue ∧ (c, m.id) ∈ s'.saved := by
  cases h; simp [upd_same]

/-- SYNC-14: a snapshot message is a projection of the server database that contains
only rows authorised for the requesting client at production time. -/
theorem snapshot_authorised {s s' : Sys} {c : Nat} (h : Step s (Act.snapshot c) s') :
    ∃ S, Msg.snap c s.srv.ckpt S ∈ s'.net ∧ ∀ k r, S k = some r → s.authz c k = true ∧
      s.srv.db k = some r := by
  cases h
  exact ⟨_, List.mem_cons_self .., fun k r hk =>
    ⟨project_authorised _ _ k r hk, project_sub _ _ k r hk⟩⟩

/-- SYNC-14: changing authorisation affects only future snapshots; rows already
delivered to a client cache are not erased by the protocol. -/
theorem authz_change_keeps_delivered {s s' : Sys} {a : Nat → Key → Bool}
    (h : Step s (Act.authzChange a) s') : s'.cl = s.cl ∧ s'.srv = s.srv := by
  cases h; simp

/-- SYNC-12 (existence of progress, not fairness): from any state where the head mutation
is queued, credentials are valid, the upload session runs and the server accepts the
client's version, there is a run of send, server processing and verdict receipt after
which the client holds that mutation's verdict. No state is a dead end. -/
theorem progress_head {s : Sys} {c : Nat} {m : Mutation} {rest : List Mutation}
    (hq : (s.cl c).queue = m :: rest) (hauth : (s.cl c).auth = Auth.valid)
    (hsess : (s.cl c).session = true) (hacc : s.srv.accepts (s.cl c).version = true) :
    ∃ acts s', Run s acts s' ∧ (s'.cl c).held m.id ≠ none := by
  have hr : (handle s.srv (s.cl c).version ((s.cl c).queue.take 1)).2 =
      Reply.verdicts [(m.id, (process1 s.srv m).2)] := by
    simp [handle, hacc, hq, processBatch]
  refine ⟨[Act.send c 1, Act.handle c (s.cl c).version ((s.cl c).queue.take 1),
    Act.recv c m.id (process1 s.srv m).2], _,
    Run.cons (Step.send hauth hsess)
      (Run.cons (Step.handle (c := c) (ver := (s.cl c).version) (ms := (s.cl c).queue.take 1)
        (List.mem_cons_self ..))
        (Run.cons (Step.recv (c := c) (id := m.id) (v := (process1 s.srv m).2)
          (vs := [(m.id, (process1 s.srv m).2)]) ?_ (List.mem_cons_self ..) hauth) Run.nil)), ?_⟩
  · show _ ∈ Msg.resp c (handle s.srv _ _).2 :: _
    rw [hr]; exact List.mem_cons_self ..
  · simp [resolve, hq, upd_same, setV]

end syncproofs
