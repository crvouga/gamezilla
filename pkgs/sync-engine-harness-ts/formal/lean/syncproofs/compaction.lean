import syncproofs.invariants

namespace syncproofs

inductive Outcome where
  | applied
  | rejected
  | unknown
  deriving DecidableEq

structure Entry where
  v : Verdict
  client : Nat
  seq : Nat

structure CServer where
  db : DB
  verdict : Nat → Option Entry
  effects : Nat → Nat
  wm : Nat → Nat

inductive CReply where
  | verdict (id : Nat) (v : Verdict)
  | stale (id : Nat)

def CReply.id : CReply → Nat
  | CReply.verdict i _ => i
  | CReply.stale i => i

def CReply.outcome : CReply → Outcome
  | CReply.verdict _ Verdict.applied => Outcome.applied
  | CReply.verdict _ Verdict.rejected => Outcome.rejected
  | CReply.stale _ => Outcome.unknown

def cprocess (s : CServer) (c : Nat) (m : Mutation) : CServer × CReply :=
  if m.seq < s.wm c then (s, CReply.stale m.id)
  else
    match s.verdict m.id with
    | some e => (s, CReply.verdict m.id e.v)
    | none =>
      match m.run s.db with
      | some d =>
        ({ s with db := d, verdict := setV s.verdict m.id ⟨Verdict.applied, c, m.seq⟩,
                  effects := bump s.effects m.id }, CReply.verdict m.id Verdict.applied)
      | none =>
        ({ s with verdict := setV s.verdict m.id ⟨Verdict.rejected, c, m.seq⟩ },
          CReply.verdict m.id Verdict.rejected)

def compactAt (s : CServer) : CServer :=
  { s with verdict := fun id =>
      match s.verdict id with
      | some e => if e.seq < s.wm e.client then none else some e
      | none => none }

structure CClient where
  queue : List Mutation
  held : Nat → Option Outcome
  nextSeq : Nat
  acked : Nat

inductive CMsg where
  | req (c : Nat) (m : Mutation)
  | resp (c : Nat) (r : CReply)
  | report (c w : Nat)

structure CSys where
  srv : CServer
  cl : Nat → CClient
  net : List CMsg
  saved : List (Nat × Nat)
  forgotten : List (Nat × Nat)
  born : Nat → Option (Nat × Nat)
  cap : Nat

inductive CAct where
  | save (c : Nat) (m : Mutation)
  | send (c : Nat) (m : Mutation)
  | handle (c : Nat) (m : Mutation)
  | recv (c : Nat) (r : CReply)
  | advance (c w : Nat)
  | report (c : Nat)
  | deliverReport (c w : Nat)
  | compact
  | revoke (c : Nat)
  | drop (net' : List CMsg)

def cresolve (c : CClient) (r : CReply) : CClient :=
  if r.id ∈ c.queue.map (·.id) then
    { c with queue := c.queue.filter (fun m => m.id ≠ r.id), held := setV c.held r.id r.outcome }
  else c

inductive CStep : CSys → CAct → CSys → Prop
  | save {s : CSys} {c : Nat} {m : Mutation} (hseq : m.seq = (s.cl c).nextSeq)
      (hfresh : s.born m.id = none) (hcap : (s.cl c).queue.length < s.cap) :
      CStep s (CAct.save c m)
        { s with
          cl := upd s.cl c
            { s.cl c with queue := (s.cl c).queue ++ [m], nextSeq := (s.cl c).nextSeq + 1 },
          saved := (c, m.id) :: s.saved, born := setV s.born m.id (c, m.seq) }
  | send {s : CSys} {c : Nat} {m : Mutation} (hm : m ∈ (s.cl c).queue) :
      CStep s (CAct.send c m) { s with net := CMsg.req c m :: s.net }
  | handle {s : CSys} {c : Nat} {m : Mutation} (hm : CMsg.req c m ∈ s.net) :
      CStep s (CAct.handle c m)
        { s with srv := (cprocess s.srv c m).1,
                 net := CMsg.resp c (cprocess s.srv c m).2 :: s.net }
  | recv {s : CSys} {c : Nat} {r : CReply} (hm : CMsg.resp c r ∈ s.net) :
      CStep s (CAct.recv c r) { s with cl := upd s.cl c (cresolve (s.cl c) r) }
  | advance {s : CSys} {c w : Nat} (hw : ∀ m ∈ (s.cl c).queue, w ≤ m.seq)
      (hle : w ≤ (s.cl c).nextSeq) :
      CStep s (CAct.advance c w)
        { s with cl := upd s.cl c { s.cl c with acked := max (s.cl c).acked w } }
  | report {s : CSys} {c : Nat} :
      CStep s (CAct.report c) { s with net := CMsg.report c (s.cl c).acked :: s.net }
  | deliverReport {s : CSys} {c w : Nat} (hm : CMsg.report c w ∈ s.net) :
      CStep s (CAct.deliverReport c w)
        { s with srv := { s.srv with wm := upd s.srv.wm c (max (s.srv.wm c) w) } }
  | compact {s : CSys} : CStep s CAct.compact { s with srv := compactAt s.srv }
  | revoke {s : CSys} {c : Nat} :
      CStep s (CAct.revoke c)
        { s with cl := upd s.cl c { s.cl c with queue := [] },
                 forgotten := (s.cl c).queue.map (fun m => (c, m.id)) ++ s.forgotten }
  | drop {s : CSys} {net' : List CMsg} (h : ∀ x ∈ net', x ∈ s.net) :
      CStep s (CAct.drop net') { s with net := net' }

inductive CRun : CSys → List CAct → CSys → Prop
  | nil {s : CSys} : CRun s [] s
  | cons {s s' s'' : CSys} {a : CAct} {as : List CAct} :
      CStep s a s' → CRun s' as s'' → CRun s (a :: as) s''

def CSys.init (cap : Nat) : CSys where
  srv := { db := DB.empty, verdict := fun _ => none, effects := fun _ => 0, wm := fun _ => 0 }
  cl := fun _ => { queue := [], held := fun _ => none, nextSeq := 0, acked := 0 }
  net := []
  saved := []
  forgotten := []
  born := fun _ => none
  cap := cap

def EffOK (s : CServer) (born : Nat → Option (Nat × Nat)) : Prop :=
  ∀ id, s.effects id ≤ 1 ∧
    (1 ≤ s.effects id → ∃ c q, born id = some (c, q) ∧ (q < s.wm c ∨ ∃ e, s.verdict id = some e))

def VerdOK (s : CServer) (born : Nat → Option (Nat × Nat)) : Prop :=
  ∀ id e, s.verdict id = some e → born id = some (e.client, e.seq)

theorem cprocess_wm (s : CServer) (c : Nat) (m : Mutation) : (cprocess s c m).1.wm = s.wm := by
  by_cases hs : m.seq < s.wm c
  · simp [cprocess, hs]
  · cases hv : s.verdict m.id with
    | some e => simp [cprocess, hs, hv]
    | none => cases hr : m.run s.db <;> simp [cprocess, hs, hv, hr]

theorem cprocess_eff (s : CServer) (c : Nat) (m : Mutation) (born : Nat → Option (Nat × Nat))
    (hb : born m.id = some (c, m.seq)) (h : EffOK s born) : EffOK (cprocess s c m).1 born := by
  intro j
  by_cases hs : m.seq < s.wm c
  · simpa [cprocess, hs] using h j
  · cases hv : s.verdict m.id with
    | some e => simpa [cprocess, hs, hv] using h j
    | none =>
      have h0 : s.effects m.id = 0 := by
        rcases Nat.eq_zero_or_pos (s.effects m.id) with h0 | h0
        · exact h0
        · obtain ⟨c', q, hq, hlt | ⟨e, he⟩⟩ := (h m.id).2 h0
          · rw [hb] at hq
            cases hq
            exact absurd hlt hs
          · rw [hv] at he; cases he
      cases hr : m.run s.db with
      | some d =>
        by_cases e : j = m.id
        · subst e
          simp [cprocess, hs, hv, hr, setV, bump, h0, hb]
        · simpa [cprocess, hs, hv, hr, setV, bump, e] using h j
      | none =>
        by_cases e : j = m.id
        · subst e
          simp [cprocess, hs, hv, hr, setV, h0]
        · simpa [cprocess, hs, hv, hr, setV, e] using h j

theorem cprocess_verd (s : CServer) (c : Nat) (m : Mutation) (born : Nat → Option (Nat × Nat))
    (hb : born m.id = some (c, m.seq)) (h : VerdOK s born) : VerdOK (cprocess s c m).1 born := by
  intro j e he
  by_cases hs : m.seq < s.wm c
  · simp [cprocess, hs] at he; exact h j e he
  · cases hv : s.verdict m.id with
    | some e0 => simp [cprocess, hs, hv] at he; exact h j e he
    | none =>
      cases hr : m.run s.db with
      | some d =>
        by_cases ej : j = m.id
        · subst ej; simp [cprocess, hs, hv, hr, setV] at he; subst he; exact hb
        · simp [cprocess, hs, hv, hr, setV, ej] at he; exact h j e he
      | none =>
        by_cases ej : j = m.id
        · subst ej; simp [cprocess, hs, hv, hr, setV] at he; subst he; exact hb
        · simp [cprocess, hs, hv, hr, setV, ej] at he; exact h j e he

theorem cprocess_stale (s : CServer) (c : Nat) (m : Mutation) (i : Nat)
    (h : (cprocess s c m).2 = CReply.stale i) : i = m.id ∧ m.seq < s.wm c := by
  by_cases hs : m.seq < s.wm c
  · simp [cprocess, hs] at h; exact ⟨h.symm, hs⟩
  · cases hv : s.verdict m.id with
    | some e => simp [cprocess, hs, hv] at h
    | none => cases hr : m.run s.db <;> simp [cprocess, hs, hv, hr] at h

/-- SYNC-13: whatever the client does (including a device restored from an old backup that
resends resolved mutations), a request below the server's watermark has no effect and is
answered with an explicit stale reply. -/
theorem below_watermark_no_effect (s : CServer) (c : Nat) (m : Mutation)
    (h : m.seq < s.wm c) : cprocess s c m = (s, CReply.stale m.id) := by
  simp [cprocess, h]

theorem compact_verd_sub (s : CServer) (id : Nat) (e : Entry)
    (h : (compactAt s).verdict id = some e) : s.verdict id = some e := by
  simp only [compactAt] at h
  cases hv : s.verdict id with
  | none => simp [hv] at h
  | some e0 =>
    simp only [hv] at h
    by_cases hlt : e0.seq < s.wm e0.client
    · simp [hlt] at h
    · simp [hlt] at h; rw [h]

theorem compact_eff (s : CServer) (born : Nat → Option (Nat × Nat)) (hv : VerdOK s born)
    (h : EffOK s born) : EffOK (compactAt s) born := by
  intro j
  refine ⟨(h j).1, fun h1 => ?_⟩
  obtain ⟨c, q, hq, hcase⟩ := (h j).2 h1
  refine ⟨c, q, hq, ?_⟩
  cases hc : (compactAt s).verdict j with
  | some e => exact Or.inr ⟨e, rfl⟩
  | none =>
    left
    rcases hcase with hlt | ⟨e, he⟩
    · exact hlt
    · have hb := hv j e he
      rw [hq] at hb
      cases hb
      simp only [compactAt, he] at hc
      by_cases hlt : e.seq < s.wm e.client
      · exact hlt
      · simp [hlt] at hc

theorem compact_verd (s : CServer) (born : Nat → Option (Nat × Nat)) (h : VerdOK s born) :
    VerdOK (compactAt s) born :=
  fun id e he => h id e (compact_verd_sub s id e he)

structure CInv (s : CSys) : Prop where
  eff : EffOK s.srv s.born
  verd : VerdOK s.srv s.born
  req : ∀ c m, CMsg.req c m ∈ s.net → s.born m.id = some (c, m.seq)
  queue : ∀ c m, m ∈ (s.cl c).queue → s.born m.id = some (c, m.seq)
  wm : ∀ c, s.srv.wm c ≤ (s.cl c).acked
  report : ∀ c w, CMsg.report c w ∈ s.net → w ≤ (s.cl c).acked
  client : ∀ c, (s.cl c).acked ≤ (s.cl c).nextSeq ∧ ∀ m ∈ (s.cl c).queue, (s.cl c).acked ≤ m.seq
  stale : ∀ c i, CMsg.resp c (CReply.stale i) ∈ s.net → ∃ q, s.born i = some (c, q) ∧ q < s.srv.wm c
  noloss : ∀ c id, (c, id) ∈ s.saved →
    id ∈ (s.cl c).queue.map (·.id) ∨ (s.cl c).held id ≠ none ∨ (c, id) ∈ s.forgotten

theorem cinit_inv (cap : Nat) : CInv (CSys.init cap) where
  eff := fun id => by simp [CSys.init]
  verd := fun id e h => by simp [CSys.init] at h
  req := fun c m h => by simp [CSys.init] at h
  queue := fun c m h => by simp [CSys.init] at h
  wm := fun c => by simp [CSys.init]
  report := fun c w h => by simp [CSys.init] at h
  client := fun c => by simp [CSys.init]
  stale := fun c i h => by simp [CSys.init] at h
  noloss := fun c id h => by simp [CSys.init] at h

theorem cresolve_acked (c : CClient) (r : CReply) : (cresolve c r).acked = c.acked := by
  unfold cresolve; split <;> rfl

theorem cresolve_nextSeq (c : CClient) (r : CReply) : (cresolve c r).nextSeq = c.nextSeq := by
  unfold cresolve; split <;> rfl

theorem cresolve_queue_sub (c : CClient) (r : CReply) :
    ∀ m ∈ (cresolve c r).queue, m ∈ c.queue := by
  intro m hm
  unfold cresolve at hm
  split at hm
  · exact (List.mem_filter.mp hm).1
  · exact hm

theorem cstep_removal {s s' : CSys} {a : CAct} (h : CStep s a s') (c : Nat) (m : Mutation)
    (hm : m ∈ (s.cl c).queue) :
    m ∈ (s'.cl c).queue ∨ (s'.cl c).held m.id ≠ none ∨ (c, m.id) ∈ s'.forgotten := by
  cases h with
  | @recv c0 r hm0 =>
    by_cases hc : c = c0
    · subst hc
      simp only [upd_same, cresolve]
      split
      · by_cases e : m.id = r.id
        · right; left; simp [setV, e]
        · left; simp [List.mem_filter, hm, e]
      · left; exact hm
    · left; simpa [upd_other _ _ _ _ hc] using hm
  | @revoke c0 =>
    by_cases hc : c = c0
    · subst hc; right; right
      simp only [List.mem_append, List.mem_map]
      left; exact ⟨m, hm, rfl⟩
    · left; simpa [upd_other _ _ _ _ hc] using hm
  | @save c0 m0 _ _ _ =>
    by_cases hc : c = c0
    · subst hc; left; simp [upd_same, hm]
    · left; simpa [upd_other _ _ _ _ hc] using hm
  | @advance c0 w _ _ =>
    by_cases hc : c = c0
    · subst hc; left; simpa [upd_same] using hm
    · left; simpa [upd_other _ _ _ _ hc] using hm
  | _ => left; exact hm

theorem cstep_held_mono {s s' : CSys} {a : CAct} (h : CStep s a s') (c id : Nat)
    (hh : (s.cl c).held id ≠ none) : (s'.cl c).held id ≠ none := by
  cases h with
  | @recv c0 r hm0 =>
    by_cases hc : c = c0
    · subst hc
      simp only [upd_same, cresolve]
      split
      · simp only [setV]
        by_cases e : id = r.id
        · simp [e]
        · simpa [e] using hh
      · exact hh
    · simpa [upd_other _ _ _ _ hc] using hh
  | @revoke c0 =>
    by_cases hc : c = c0
    · subst hc; simpa [upd_same] using hh
    · simpa [upd_other _ _ _ _ hc] using hh
  | @save c0 m0 _ _ _ =>
    by_cases hc : c = c0
    · subst hc; simpa [upd_same] using hh
    · simpa [upd_other _ _ _ _ hc] using hh
  | @advance c0 w _ _ =>
    by_cases hc : c = c0
    · subst hc; simpa [upd_same] using hh
    · simpa [upd_other _ _ _ _ hc] using hh
  | _ => exact hh

theorem cstep_forgotten_mono {s s' : CSys} {a : CAct} (h : CStep s a s') :
    ∀ x ∈ s.forgotten, x ∈ s'.forgotten := by
  cases h with
  | revoke => intro x hx; exact List.mem_append_right _ hx
  | _ => intro x hx; exact hx

theorem cstep_noloss {s s' : CSys} {a : CAct} (h : CStep s a s') (hi : CInv s) :
    ∀ c id, (c, id) ∈ s'.saved →
      id ∈ (s'.cl c).queue.map (·.id) ∨ (s'.cl c).held id ≠ none ∨ (c, id) ∈ s'.forgotten := by
  intro c id hs'
  have old : (c, id) ∈ s.saved →
      id ∈ (s'.cl c).queue.map (·.id) ∨ (s'.cl c).held id ≠ none ∨ (c, id) ∈ s'.forgotten := by
    intro hold
    rcases hi.noloss c id hold with hq | hh | hf
    · obtain ⟨m, hm, rfl⟩ := List.mem_map.mp hq
      rcases cstep_removal h c m hm with h1 | h2 | h3
      · exact Or.inl (List.mem_map.mpr ⟨m, h1, rfl⟩)
      · exact Or.inr (Or.inl h2)
      · exact Or.inr (Or.inr h3)
    · exact Or.inr (Or.inl (cstep_held_mono h c id hh))
    · exact Or.inr (Or.inr (cstep_forgotten_mono h _ hf))
  by_cases hold : (c, id) ∈ s.saved
  · exact old hold
  · cases h with
    | @save c0 m0 _ _ _ =>
      simp only [List.mem_cons] at hs'
      rcases hs' with e | e
      · injection e with h1 h2
        subst h1; subst h2
        left
        simp [upd_same]
      · exact absurd e hold
    | _ => exact absurd hs' hold

theorem cinv_shrink (s : CSys) (cl' : Nat → CClient) (f' : List (Nat × Nat)) (hi : CInv s)
    (hq : ∀ c', ∀ m' ∈ (cl' c').queue, m' ∈ (s.cl c').queue)
    (ha : ∀ c', (cl' c').acked = (s.cl c').acked)
    (hn : ∀ c', (cl' c').nextSeq = (s.cl c').nextSeq)
    (hno : ∀ c id, (c, id) ∈ s.saved →
      id ∈ (cl' c).queue.map (·.id) ∨ (cl' c).held id ≠ none ∨ (c, id) ∈ f') :
    CInv { s with cl := cl', forgotten := f' } :=
  ⟨hi.eff, hi.verd, hi.req, fun c' m' hmem => hi.queue c' m' (hq c' m' hmem),
    fun c' => by show s.srv.wm c' ≤ (cl' c').acked; rw [ha c']; exact hi.wm c',
    fun c' w hmem => by show w ≤ (cl' c').acked; rw [ha c']; exact hi.report c' w hmem,
    fun c' => by
      show (cl' c').acked ≤ (cl' c').nextSeq ∧ ∀ m ∈ (cl' c').queue, (cl' c').acked ≤ m.seq
      rw [ha c', hn c']
      exact ⟨(hi.client c').1, fun m' hmem => (hi.client c').2 m' (hq c' m' hmem)⟩,
    hi.stale, hno⟩

theorem cstep_inv {s s' : CSys} {a : CAct} (h : CStep s a s') (hi : CInv s) : CInv s' := by
  have mono : ∀ (b b' : Nat → Option (Nat × Nat)), (∀ j x, b j = some x → b' j = some x) →
      ∀ (v : CServer), EffOK v b → VerdOK v b → EffOK v b' ∧ VerdOK v b' := by
    intro b b' hm v he hv
    refine ⟨fun id => ⟨(he id).1, fun h1 => ?_⟩, fun id e hid => hm _ _ (hv id e hid)⟩
    obtain ⟨c, q, hq, hc⟩ := (he id).2 h1
    exact ⟨c, q, hm _ _ hq, hc⟩
  have noloss := cstep_noloss h hi
  cases h with
  | @save c m hseq hfresh hcap =>
    have hm : ∀ j x, s.born j = some x → (setV s.born m.id (c, m.seq)) j = some x := by
      intro j x hj
      by_cases e : j = m.id
      · subst e; rw [hfresh] at hj; cases hj
      · simpa [setV, e] using hj
    obtain ⟨he, hv⟩ := mono _ _ hm _ hi.eff hi.verd
    refine ⟨he, hv, ?_, ?_, ?_, ?_, ?_, ?_, noloss⟩
    · intro c' m' hmem; exact hm _ _ (hi.req c' m' hmem)
    · intro c' m' hmem
      by_cases hc : c' = c
      · subst hc
        simp only [upd_same, List.mem_append, List.mem_singleton] at hmem
        rcases hmem with h1 | h1
        · exact hm _ _ (hi.queue c' m' h1)
        · subst h1; simp [setV]
      · simp only [upd_other _ _ _ _ hc] at hmem
        exact hm _ _ (hi.queue c' m' hmem)
    · intro c'
      by_cases hc : c' = c
      · subst hc; simpa [upd_same] using hi.wm c'
      · simpa [upd_other _ _ _ _ hc] using hi.wm c'
    · intro c' w hmem
      by_cases hc : c' = c
      · subst hc; simpa [upd_same] using hi.report c' w hmem
      · simpa [upd_other _ _ _ _ hc] using hi.report c' w hmem
    · intro c'
      by_cases hc : c' = c
      · subst hc
        simp only [upd_same, List.mem_append, List.mem_singleton]
        refine ⟨Nat.le_succ_of_le (hi.client c').1, ?_⟩
        intro m' hmem
        rcases hmem with h1 | h1
        · exact (hi.client c').2 m' h1
        · subst h1; rw [hseq]; exact (hi.client c').1
      · simpa [upd_other _ _ _ _ hc] using hi.client c'
    · intro c' i hmem
      obtain ⟨q, hq, hlt⟩ := hi.stale c' i hmem
      exact ⟨q, hm _ _ hq, hlt⟩
  | @send c m hm =>
    refine ⟨hi.eff, hi.verd, ?_, hi.queue, hi.wm, ?_, hi.client, ?_, noloss⟩
    · intro c' m' hmem
      simp only [List.mem_cons] at hmem
      rcases hmem with e | e
      · injection e with e1 e2; subst e1; subst e2; exact hi.queue _ _ hm
      · exact hi.req c' m' e
    · intro c' w hmem
      simp only [List.mem_cons] at hmem
      rcases hmem with e | e
      · cases e
      · exact hi.report c' w e
    · intro c' i hmem
      simp only [List.mem_cons] at hmem
      rcases hmem with e | e
      · cases e
      · exact hi.stale c' i e
  | @handle c m hm =>
    have hb := hi.req c m hm
    have hw := cprocess_wm s.srv c m
    refine ⟨cprocess_eff _ _ _ _ hb hi.eff, cprocess_verd _ _ _ _ hb hi.verd, ?_, hi.queue,
      ?_, ?_, hi.client, ?_, noloss⟩
    · intro c' m' hmem
      simp only [List.mem_cons] at hmem
      rcases hmem with e | e
      · cases e
      · exact hi.req c' m' e
    · intro c'; show (cprocess s.srv c m).1.wm c' ≤ _; rw [hw]; exact hi.wm c'
    · intro c' w hmem
      simp only [List.mem_cons] at hmem
      rcases hmem with e | e
      · cases e
      · exact hi.report c' w e
    · intro c' i hmem
      simp only [List.mem_cons] at hmem
      rcases hmem with e | e
      · injection e with e1 e2
        subst e1
        obtain ⟨hi1, hlt⟩ := cprocess_stale _ _ _ _ e2.symm
        subst hi1
        exact ⟨m.seq, hb, by show _ < (cprocess s.srv c' m).1.wm c'; rw [hw]; exact hlt⟩
      · obtain ⟨q, hq, hlt⟩ := hi.stale c' i e
        exact ⟨q, hq, by show _ < (cprocess s.srv c m).1.wm c'; rw [hw]; exact hlt⟩
  | @recv c r hm =>
    have hq : ∀ c', ∀ m' ∈ (upd s.cl c (cresolve (s.cl c) r) c').queue, m' ∈ (s.cl c').queue := by
      intro c' m' hmem
      by_cases hc : c' = c
      · subst hc; simp only [upd_same] at hmem; exact cresolve_queue_sub _ _ _ hmem
      · simpa [upd_other _ _ _ _ hc] using hmem
    have ha : ∀ c', (upd s.cl c (cresolve (s.cl c) r) c').acked = (s.cl c').acked := by
      intro c'; by_cases hc : c' = c
      · subst hc; simp [upd_same, cresolve_acked]
      · simp [upd_other _ _ _ _ hc]
    have hn : ∀ c', (upd s.cl c (cresolve (s.cl c) r) c').nextSeq = (s.cl c').nextSeq := by
      intro c'; by_cases hc : c' = c
      · subst hc; simp [upd_same, cresolve_nextSeq]
      · simp [upd_other _ _ _ _ hc]
    exact cinv_shrink s _ s.forgotten hi hq ha hn noloss
  | @advance c w hw hle =>
    have hqs : ∀ c', (upd s.cl c { s.cl c with acked := max (s.cl c).acked w } c').queue
        = (s.cl c').queue := by
      intro c'; by_cases hc : c' = c
      · subst hc; simp [upd_same]
      · simp [upd_other _ _ _ _ hc]
    refine ⟨hi.eff, hi.verd, hi.req, fun c' m' hmem => hi.queue c' m' (by rwa [hqs] at hmem),
      ?_, ?_, ?_, hi.stale, noloss⟩
    · intro c'
      by_cases hc : c' = c
      · subst hc; simp only [upd_same]; exact Nat.le_trans (hi.wm c') (Nat.le_max_left _ _)
      · simpa [upd_other _ _ _ _ hc] using hi.wm c'
    · intro c' w' hmem
      by_cases hc : c' = c
      · subst hc; simp only [upd_same]
        exact Nat.le_trans (hi.report c' w' hmem) (Nat.le_max_left _ _)
      · simpa [upd_other _ _ _ _ hc] using hi.report c' w' hmem
    · intro c'
      by_cases hc : c' = c
      · subst hc
        simp only [upd_same]
        exact ⟨Nat.max_le.mpr ⟨(hi.client c').1, hle⟩, fun m' hmem =>
          Nat.max_le.mpr ⟨(hi.client c').2 m' hmem, hw m' hmem⟩⟩
      · simpa [upd_other _ _ _ _ hc] using hi.client c'
  | @report c =>
    refine ⟨hi.eff, hi.verd, ?_, hi.queue, hi.wm, ?_, hi.client, ?_, noloss⟩
    · intro c' m' hmem
      simp only [List.mem_cons] at hmem
      rcases hmem with e | e
      · cases e
      · exact hi.req c' m' e
    · intro c' w hmem
      simp only [List.mem_cons] at hmem
      rcases hmem with e | e
      · injection e with e1 e2; subst e1; subst e2; exact Nat.le_refl _
      · exact hi.report c' w e
    · intro c' i hmem
      simp only [List.mem_cons] at hmem
      rcases hmem with e | e
      · cases e
      · exact hi.stale c' i e
  | @deliverReport c w hm =>
    have hmono : ∀ c', s.srv.wm c' ≤ (upd s.srv.wm c (max (s.srv.wm c) w)) c' := by
      intro c'; by_cases hc : c' = c
      · subst hc; simp only [upd_same]; exact Nat.le_max_left _ _
      · simp [upd_other _ _ _ _ hc]
    refine ⟨?_, hi.verd, hi.req, hi.queue, ?_, hi.report, hi.client, ?_, noloss⟩
    · intro id
      refine ⟨(hi.eff id).1, fun h1 => ?_⟩
      obtain ⟨c0, q, hq, hc⟩ := (hi.eff id).2 h1
      refine ⟨c0, q, hq, ?_⟩
      rcases hc with hlt | hex
      · exact Or.inl (Nat.lt_of_lt_of_le hlt (hmono c0))
      · exact Or.inr hex
    · intro c'
      by_cases hc : c' = c
      · subst hc; simp only [upd_same]
        exact Nat.max_le.mpr ⟨hi.wm c', hi.report c' w hm⟩
      · simpa [upd_other _ _ _ _ hc] using hi.wm c'
    · intro c' i hmem
      obtain ⟨q, hq, hlt⟩ := hi.stale c' i hmem
      exact ⟨q, hq, Nat.lt_of_lt_of_le hlt (hmono c')⟩
  | compact =>
    exact ⟨compact_eff _ _ hi.verd hi.eff, compact_verd _ _ hi.verd, hi.req, hi.queue, hi.wm,
      hi.report, hi.client, hi.stale, noloss⟩
  | @revoke c =>
    have hq : ∀ c', ∀ m' ∈ (upd s.cl c { s.cl c with queue := [] } c').queue,
        m' ∈ (s.cl c').queue := by
      intro c' m' hmem
      by_cases hc : c' = c
      · subst hc; simp [upd_same] at hmem
      · simpa [upd_other _ _ _ _ hc] using hmem
    have ha : ∀ c', (upd s.cl c { s.cl c with queue := [] } c').acked = (s.cl c').acked := by
      intro c'; by_cases hc : c' = c
      · subst hc; simp [upd_same]
      · simp [upd_other _ _ _ _ hc]
    have hn : ∀ c', (upd s.cl c { s.cl c with queue := [] } c').nextSeq = (s.cl c').nextSeq := by
      intro c'; by_cases hc : c' = c
      · subst hc; simp [upd_same]
      · simp [upd_other _ _ _ _ hc]
    exact cinv_shrink s _ _ hi hq ha hn noloss
  | @drop net' hsub =>
    exact ⟨hi.eff, hi.verd, fun c m h => hi.req c m (hsub _ h), hi.queue, hi.wm,
      fun c w h => hi.report c w (hsub _ h), hi.client,
      fun c i h => hi.stale c i (hsub _ h), noloss⟩

theorem cinv_run {s s' : CSys} {acts : List CAct} (hi : CInv s) (r : CRun s acts s') : CInv s' := by
  induction r with
  | nil => exact hi
  | cons hs _ ih => exact ih (cstep_inv hs hi)

theorem creachable_inv (cap : Nat) {s : CSys} {acts : List CAct}
    (r : CRun (CSys.init cap) acts s) : CInv s :=
  cinv_run (cinit_inv cap) r

/-- SYNC-13: with watermark-based compaction of the server's verdict records,
interleaved arbitrarily with duplicated, reordered and lost requests, redelivery of
old requests, reports and compaction, a mutation still changes the database at most once. -/
theorem compaction_at_most_once (cap : Nat) {s : CSys} {acts : List CAct}
    (r : CRun (CSys.init cap) acts s) (id : Nat) : s.srv.effects id ≤ 1 :=
  ((creachable_inv cap r).eff id).1

/-- SYNC-13: with compaction, a locally saved mutation is still never silently lost: it
is queued, or its outcome (applied, rejected or an explicit unknown) is held by the
client, or it was discarded by the specified revocation exit. -/
theorem compaction_no_silent_loss (cap : Nat) {s : CSys} {acts : List CAct}
    (r : CRun (CSys.init cap) acts s) (c id : Nat) (h : (c, id) ∈ s.saved) :
    id ∈ (s.cl c).queue.map (·.id) ∨ (s.cl c).held id ≠ none ∨ (c, id) ∈ s.forgotten :=
  (creachable_inv cap r).noloss c id h

/-- SYNC-13: the explicit unknown-outcome answer can never reach a mutation that is
still queued: the client only reports a watermark below every queued sequence number, so
the server only answers `stale` for mutations the client has already resolved. -/
theorem stale_never_hits_queue (cap : Nat) {s : CSys} {acts : List CAct}
    (r : CRun (CSys.init cap) acts s) (c i : Nat)
    (h : CMsg.resp c (CReply.stale i) ∈ s.net) : i ∉ (s.cl c).queue.map (·.id) := by
  have hi := creachable_inv cap r
  obtain ⟨q, hq, hlt⟩ := hi.stale c i h
  intro hmem
  obtain ⟨m, hm, rfl⟩ := List.mem_map.mp hmem
  have hb := hi.queue c m hm
  rw [hq] at hb
  cases hb
  have h1 := hi.wm c
  have h2 := (hi.client c).2 m hm
  omega

/-- SYNC-13: the server's watermark for a client never exceeds the sequence number of
anything that client still has queued. -/
theorem watermark_below_queue (cap : Nat) {s : CSys} {acts : List CAct}
    (r : CRun (CSys.init cap) acts s) (c : Nat) (m : Mutation) (hm : m ∈ (s.cl c).queue) :
    s.srv.wm c ≤ m.seq := by
  have hi := creachable_inv cap r
  exact Nat.le_trans (hi.wm c) ((hi.client c).2 m hm)

inductive UStep : Sys → Sys → Prop
  | base {s s' : Sys} {a : Act} : Step s a s' → UStep s s'
  | forget {s : Sys} (id : Nat) :
      UStep s { s with srv := { s.srv with verdict := fun j => if j = id then none else s.srv.verdict j } }

inductive URun : Sys → Sys → Prop
  | refl {s : Sys} : URun s s
  | step {s s' s'' : Sys} : URun s s' → UStep s' s'' → URun s s''

def probeMutation : Mutation where
  id := 7
  seq := 1
  writes := []
  run := fun db => some db
  frame := fun db db' h _ _ => by
    cases h; rfl

/-- SYNC-13 (necessity): in the main machine extended with unconditional deletion of a
verdict record (age-based or capacity-based pruning), there is a reachable state in which
one mutation changed the database twice: the client's request is still in flight, the
server forgets the verdict, and the redelivered request is applied again. Watermark
compaction is safe only because it deletes records the client has promised never to
resend. -/
theorem unconditional_pruning_double_effect :
    ∃ s, URun (Sys.init 1 (fun _ => true)) s ∧ s.srv.effects 7 = 2 := by
  refine ⟨_, URun.step (URun.step (URun.step (URun.step (URun.step URun.refl
    (UStep.base (Step.save (c := 0) (m := probeMutation) (by simp [Sys.init]) (by simp [Sys.init]))))
    (UStep.base (Step.send (c := 0) (n := 1) (by simp [Sys.init, upd_same]) (by simp [Sys.init, upd_same]))))
    (UStep.base (Step.handle (c := 0) (ver := 0) (ms := [probeMutation]) (by simp [Sys.init, upd_same]))))
    (UStep.forget 7))
    (UStep.base (Step.handle (c := 0) (ver := 0) (ms := [probeMutation]) (by simp [Sys.init, upd_same]))),
    ?_⟩
  simp [handle, processBatch, process1, probeMutation, bump, setV, Sys.init]

end syncproofs
