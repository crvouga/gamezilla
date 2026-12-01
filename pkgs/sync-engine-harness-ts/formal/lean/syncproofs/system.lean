import syncproofs.client

namespace syncproofs

def upd {α : Type} (f : Nat → α) (c : Nat) (x : α) : Nat → α :=
  fun j => if j = c then x else f j

theorem upd_same {α : Type} (f : Nat → α) (c : Nat) (x : α) : upd f c x c = x := by
  simp [upd]

theorem upd_other {α : Type} (f : Nat → α) (c j : Nat) (x : α) (h : j ≠ c) :
    upd f c x j = f j := by
  simp [upd, h]

theorem upd_self {α : Type} (f : Nat → α) (c : Nat) : upd f c (f c) = f := by
  funext j
  by_cases h : j = c
  · subst h; simp [upd]
  · simp [upd, h]

inductive Msg where
  | req (c ver : Nat) (ms : List Mutation)
  | resp (c : Nat) (r : Reply)
  | snap (c ck : Nat) (S : DB)

structure Sys where
  srv : Server
  cl : Nat → Client
  net : List Msg
  saved : List (Nat × Nat)
  forgotten : List (Nat × Nat)
  authz : Nat → Key → Bool
  cap : Nat

inductive Act where
  | save (c : Nat) (m : Mutation)
  | saveRefused (c : Nat) (m : Mutation)
  | send (c n : Nat)
  | handle (c ver : Nat) (ms : List Mutation)
  | snapshot (c : Nat)
  | merge (c ck : Nat) (S : DB)
  | recv (c id : Nat) (v : Verdict)
  | recvUpgrade (c : Nat)
  | drop (net' : List Msg)
  | crash (c : Nat)
  | restart (c : Nat)
  | authExpire (c : Nat)
  | authRefresh (c : Nat)
  | authRevoke (c : Nat)
  | signIn (c : Nat)
  | upgrade (c ver : Nat)
  | deploy (acc : Nat → Bool)
  | serverWrite (f : DB → DB)
  | authzChange (a : Nat → Key → Bool)

def resolve (c : Client) (id : Nat) (v : Verdict) : Client :=
  if id ∈ c.queue.map (·.id) then
    { c with queue := c.queue.filter (fun m => m.id ≠ id), held := setV c.held id v }
  else c

inductive Step : Sys → Act → Sys → Prop
  | save {s : Sys} {c : Nat} {m : Mutation}
      (hcap : (s.cl c).queue.length < s.cap) (hauth : (s.cl c).auth ≠ Auth.revoked) :
      Step s (Act.save c m)
        { s with cl := upd s.cl c { s.cl c with queue := (s.cl c).queue ++ [m] },
                 saved := (c, m.id) :: s.saved }
  | saveRefused {s : Sys} {c : Nat} {m : Mutation}
      (hcap : s.cap ≤ (s.cl c).queue.length) : Step s (Act.saveRefused c m) s
  | send {s : Sys} {c n : Nat}
      (hauth : (s.cl c).auth = Auth.valid) (hsess : (s.cl c).session = true) :
      Step s (Act.send c n)
        { s with net := Msg.req c (s.cl c).version ((s.cl c).queue.take n) :: s.net }
  | handle {s : Sys} {c ver : Nat} {ms : List Mutation}
      (hm : Msg.req c ver ms ∈ s.net) :
      Step s (Act.handle c ver ms)
        { s with srv := (handle s.srv ver ms).1,
                 net := Msg.resp c (handle s.srv ver ms).2 :: s.net }
  | snapshot {s : Sys} {c : Nat} :
      Step s (Act.snapshot c)
        { s with net := Msg.snap c s.srv.ckpt (project (s.authz c) s.srv.db) :: s.net }
  | merge {s : Sys} {c ck : Nat} {S : DB} (hm : Msg.snap c ck S ∈ s.net) :
      Step s (Act.merge c ck S) { s with cl := upd s.cl c (mergeSnap (s.cl c) ck S) }
  | recv {s : Sys} {c id : Nat} {v : Verdict} {vs : List (Nat × Verdict)}
      (hm : Msg.resp c (Reply.verdicts vs) ∈ s.net) (hv : (id, v) ∈ vs)
      (hauth : (s.cl c).auth = Auth.valid) :
      Step s (Act.recv c id v) { s with cl := upd s.cl c (resolve (s.cl c) id v) }
  | recvUpgrade {s : Sys} {c : Nat} (hm : Msg.resp c Reply.upgradeRequired ∈ s.net) :
      Step s (Act.recvUpgrade c) s
  | drop {s : Sys} {net' : List Msg} (h : ∀ x ∈ net', x ∈ s.net) :
      Step s (Act.drop net') { s with net := net' }
  | crash {s : Sys} {c : Nat} :
      Step s (Act.crash c) { s with cl := upd s.cl c { s.cl c with session := false } }
  | restart {s : Sys} {c : Nat} :
      Step s (Act.restart c) { s with cl := upd s.cl c { s.cl c with session := true } }
  | authExpire {s : Sys} {c : Nat} (h : (s.cl c).auth = Auth.valid) :
      Step s (Act.authExpire c) { s with cl := upd s.cl c { s.cl c with auth := Auth.expired } }
  | authRefresh {s : Sys} {c : Nat} (h : (s.cl c).auth = Auth.expired) :
      Step s (Act.authRefresh c) { s with cl := upd s.cl c { s.cl c with auth := Auth.valid } }
  | authRevoke {s : Sys} {c : Nat} :
      Step s (Act.authRevoke c)
        { s with
          cl := upd s.cl c
            { s.cl c with queue := [], cache := DB.empty, ckpt := none, auth := Auth.revoked },
          forgotten := (s.cl c).queue.map (fun m => (c, m.id)) ++ s.forgotten }
  | signIn {s : Sys} {c : Nat} (h : (s.cl c).auth = Auth.revoked) :
      Step s (Act.signIn c) { s with cl := upd s.cl c { s.cl c with auth := Auth.valid } }
  | upgrade {s : Sys} {c ver : Nat} :
      Step s (Act.upgrade c ver)
        { s with cl := upd s.cl c { s.cl c with version := ver, cache := DB.empty, ckpt := none } }
  | deploy {s : Sys} {acc : Nat → Bool} :
      Step s (Act.deploy acc) { s with srv := { s.srv with accepts := acc } }
  | serverWrite {s : Sys} {f : DB → DB} :
      Step s (Act.serverWrite f)
        { s with srv := { s.srv with db := f s.srv.db, ckpt := s.srv.ckpt + 1 } }
  | authzChange {s : Sys} {a : Nat → Key → Bool} :
      Step s (Act.authzChange a) { s with authz := a }

inductive Run : Sys → List Act → Sys → Prop
  | nil {s : Sys} : Run s [] s
  | cons {s s' s'' : Sys} {a : Act} {as : List Act} :
      Step s a s' → Run s' as s'' → Run s (a :: as) s''

def Sys.init (cap : Nat) (acc : Nat → Bool) : Sys where
  srv := { db := DB.empty, verdict := fun _ => none, effects := fun _ => 0, ckpt := 0, accepts := acc }
  cl := fun _ =>
    { cache := DB.empty, ckpt := none, queue := [], held := fun _ => none, version := 0,
      auth := Auth.valid, session := true }
  net := []
  saved := []
  forgotten := []
  authz := fun _ _ => true
  cap := cap

def Reachable (s0 s : Sys) : Prop := ∃ acts, Run s0 acts s

structure Inv (s : Sys) : Prop where
  srv : SrvInv s.srv
  resp : ∀ c vs, Msg.resp c (Reply.verdicts vs) ∈ s.net →
    ∀ p ∈ vs, s.srv.verdict p.1 = some p.2
  held : ∀ c id v, (s.cl c).held id = some v → s.srv.verdict id = some v
  noloss : ∀ c id, (c, id) ∈ s.saved →
    id ∈ (s.cl c).queue.map (·.id) ∨ (s.cl c).held id ≠ none ∨ (c, id) ∈ s.forgotten

theorem init_inv (cap : Nat) (acc : Nat → Bool) : Inv (Sys.init cap acc) where
  srv := fun id => by simp [Sys.init]
  resp := fun c vs h => by simp [Sys.init] at h
  held := fun c id v h => by simp [Sys.init] at h
  noloss := fun c id h => by simp [Sys.init] at h

/-- SYNC-03: a verdict recorded by the server is never changed or removed by any step. -/
theorem step_verdict_stable {s s' : Sys} {a : Act} (h : Step s a s') (id : Nat) (v : Verdict)
    (hv : s.srv.verdict id = some v) : s'.srv.verdict id = some v := by
  cases h with
  | handle hm => exact handle_stable _ _ _ _ _ hv
  | _ => exact hv

theorem step_srv_inv {s s' : Sys} {a : Act} (h : Step s a s') (hi : SrvInv s.srv) :
    SrvInv s'.srv := by
  cases h with
  | handle hm => exact handle_inv _ _ _ hi
  | _ => exact hi

/-- SYNC-06 (server): the server checkpoint never decreases. -/
theorem step_srv_ckpt_mono {s s' : Sys} {a : Act} (h : Step s a s') : s.srv.ckpt ≤ s'.srv.ckpt := by
  cases h with
  | handle hm => exact handle_ckpt_mono _ _ _
  | serverWrite => exact Nat.le_succ _
  | _ => exact Nat.le_refl _

theorem step_saved_mono {s s' : Sys} {a : Act} (h : Step s a s') :
    ∀ x ∈ s.saved, x ∈ s'.saved := by
  cases h with
  | save hcap hauth => intro x hx; exact List.mem_cons_of_mem _ hx
  | _ => intro x hx; exact hx

theorem step_forgotten_mono {s s' : Sys} {a : Act} (h : Step s a s') :
    ∀ x ∈ s.forgotten, x ∈ s'.forgotten := by
  cases h with
  | authRevoke => intro x hx; exact List.mem_append_right _ hx
  | _ => intro x hx; exact hx

theorem step_held_mono {s s' : Sys} {a : Act} (h : Step s a s') (c id : Nat)
    (hh : (s.cl c).held id ≠ none) : (s'.cl c).held id ≠ none := by
  cases h with
  | @recv c0 id0 v0 vs hm hv hauth =>
    by_cases hc : c = c0
    · subst hc
      simp only [upd_same, resolve]
      split
      · simp only [setV]
        by_cases e : id = id0
        · simp [e]
        · simpa [e] using hh
      · exact hh
    · simpa [upd_other _ _ _ _ hc] using hh
  | @crash c0 =>
    by_cases hc : c = c0
    · subst hc; simpa [upd_same] using hh
    · simpa [upd_other _ _ _ _ hc] using hh
  | @restart c0 =>
    by_cases hc : c = c0
    · subst hc; simpa [upd_same] using hh
    · simpa [upd_other _ _ _ _ hc] using hh
  | @authExpire c0 _ =>
    by_cases hc : c = c0
    · subst hc; simpa [upd_same] using hh
    · simpa [upd_other _ _ _ _ hc] using hh
  | @authRefresh c0 _ =>
    by_cases hc : c = c0
    · subst hc; simpa [upd_same] using hh
    · simpa [upd_other _ _ _ _ hc] using hh
  | @authRevoke c0 =>
    by_cases hc : c = c0
    · subst hc; simpa [upd_same] using hh
    · simpa [upd_other _ _ _ _ hc] using hh
  | @signIn c0 _ =>
    by_cases hc : c = c0
    · subst hc; simpa [upd_same] using hh
    · simpa [upd_other _ _ _ _ hc] using hh
  | @upgrade c0 v0 =>
    by_cases hc : c = c0
    · subst hc; simpa [upd_same] using hh
    · simpa [upd_other _ _ _ _ hc] using hh
  | @save c0 m0 _ _ =>
    by_cases hc : c = c0
    · subst hc; simpa [upd_same] using hh
    · simpa [upd_other _ _ _ _ hc] using hh
  | @merge c0 ck S _ =>
    by_cases hc : c = c0
    · subst hc
      simp only [upd_same]
      by_cases f : isFresh (s.cl c).ckpt ck = true
      · simpa [mergeSnap, f] using hh
      · have f' : isFresh (s.cl c).ckpt ck = false := by simpa using f
        simpa [merge_stale_identity _ _ _ f'] using hh
    · simpa [upd_other _ _ _ _ hc] using hh
  | _ => exact hh

def Act.removes (c : Nat) : Act → Prop
  | Act.recv c' _ _ => c' = c
  | Act.authRevoke c' => c' = c
  | _ => False

/-- SYNC-05: a queue entry leaves the queue only through a verdict receipt (recorded
durably in the same step) or the specified revocation exit; every other action keeps it. -/
theorem step_queue_cases {s s' : Sys} {a : Act} (h : Step s a s') (c : Nat) (m : Mutation)
    (hm : m ∈ (s.cl c).queue) :
    m ∈ (s'.cl c).queue ∨
      (a.removes c ∧ ((s'.cl c).held m.id ≠ none ∨ (c, m.id) ∈ s'.forgotten)) := by
  cases h with
  | @recv c0 id0 v0 vs hm0 hv hauth =>
    by_cases hc : c = c0
    · subst hc
      simp only [upd_same, resolve]
      split
      · by_cases e : m.id = id0
        · right; refine ⟨rfl, Or.inl ?_⟩; simp [setV, e]
        · left; simp [List.mem_filter, hm, e]
      · left; exact hm
    · left; simpa [upd_other _ _ _ _ hc] using hm
  | @authRevoke c0 =>
    by_cases hc : c = c0
    · subst hc; right
      refine ⟨rfl, Or.inr ?_⟩
      simp only [List.mem_append, List.mem_map]
      left; exact ⟨m, hm, rfl⟩
    · left; simpa [upd_other _ _ _ _ hc] using hm
  | @save c0 m0 _ _ =>
    by_cases hc : c = c0
    · subst hc; left; simp [upd_same, hm]
    · left; simpa [upd_other _ _ _ _ hc] using hm
  | @merge c0 ck S _ =>
    by_cases hc : c = c0
    · subst hc
      left
      simp only [upd_same]
      by_cases f : isFresh (s.cl c).ckpt ck = true
      · simpa [mergeSnap, f] using hm
      · have f' : isFresh (s.cl c).ckpt ck = false := by simpa using f
        simpa [merge_stale_identity _ _ _ f'] using hm
    · left; simpa [upd_other _ _ _ _ hc] using hm
  | @crash c0 =>
    by_cases hc : c = c0
    · subst hc; left; simpa [upd_same] using hm
    · left; simpa [upd_other _ _ _ _ hc] using hm
  | @restart c0 =>
    by_cases hc : c = c0
    · subst hc; left; simpa [upd_same] using hm
    · left; simpa [upd_other _ _ _ _ hc] using hm
  | @authExpire c0 _ =>
    by_cases hc : c = c0
    · subst hc; left; simpa [upd_same] using hm
    · left; simpa [upd_other _ _ _ _ hc] using hm
  | @authRefresh c0 _ =>
    by_cases hc : c = c0
    · subst hc; left; simpa [upd_same] using hm
    · left; simpa [upd_other _ _ _ _ hc] using hm
  | @signIn c0 _ =>
    by_cases hc : c = c0
    · subst hc; left; simpa [upd_same] using hm
    · left; simpa [upd_other _ _ _ _ hc] using hm
  | @upgrade c0 v0 =>
    by_cases hc : c = c0
    · subst hc; left; simpa [upd_same] using hm
    · left; simpa [upd_other _ _ _ _ hc] using hm
  | _ => left; exact hm

theorem step_queue_removal {s s' : Sys} {a : Act} (h : Step s a s') (c : Nat) (m : Mutation)
    (hm : m ∈ (s.cl c).queue) :
    m ∈ (s'.cl c).queue ∨ (s'.cl c).held m.id ≠ none ∨ (c, m.id) ∈ s'.forgotten := by
  rcases step_queue_cases h c m hm with h1 | ⟨_, h2 | h3⟩
  · exact Or.inl h1
  · exact Or.inr (Or.inl h2)
  · exact Or.inr (Or.inr h3)

/-- SYNC-05: any action other than a verdict receipt for this client or its revocation
keeps every queue entry. -/
theorem step_keeps_queue {s s' : Sys} {a : Act} (h : Step s a s') (c : Nat)
    (hn : ¬ a.removes c) : ∀ m ∈ (s.cl c).queue, m ∈ (s'.cl c).queue := by
  intro m hm
  rcases step_queue_cases h c m hm with h1 | ⟨h2, _⟩
  · exact h1
  · exact absurd h2 hn

/-- SYNC-05: over a run of any length that contains no verdict receipt for `c` and no
revocation of `c` (any number of server steps, deployments, other clients, crashes,
credential expiries, upgrades), every queued mutation of `c` is still queued. -/
theorem run_keeps_queue {s s' : Sys} {acts : List Act} (r : Run s acts s') (c : Nat)
    (hn : ∀ a ∈ acts, ¬ a.removes c) : ∀ m ∈ (s.cl c).queue, m ∈ (s'.cl c).queue := by
  induction r with
  | nil => intro m hm; exact hm
  | cons hs _ ih =>
    intro m hm
    exact ih (fun a ha => hn a (List.mem_cons_of_mem _ ha)) m
      (step_keeps_queue hs c (hn _ (List.mem_cons_self ..)) m hm)

/-- SYNC-06: a client's stored checkpoint never decreases, except by an explicit cache
wipe (upgrade or revocation) that resets it so the next snapshot is accepted. -/
theorem step_client_ckpt {s s' : Sys} {a : Act} (h : Step s a s') (c : Nat) :
    ckptLe (s.cl c).ckpt (s'.cl c).ckpt ∨ (s'.cl c).ckpt = none := by
  have refl : ∀ x : Option Nat, ckptLe x x := fun x p hp => ⟨p, hp, Nat.le_refl _⟩
  cases h with
  | @merge c0 ck S _ =>
    by_cases hc : c = c0
    · subst hc; left; simpa [upd_same] using merge_ckpt_mono (s.cl c) ck S
    · left; simpa [upd_other _ _ _ _ hc] using refl (s.cl c).ckpt
  | @upgrade c0 v0 =>
    by_cases hc : c = c0
    · subst hc; right; simp [upd_same]
    · left; simpa [upd_other _ _ _ _ hc] using refl (s.cl c).ckpt
  | @authRevoke c0 =>
    by_cases hc : c = c0
    · subst hc; right; simp [upd_same]
    · left; simpa [upd_other _ _ _ _ hc] using refl (s.cl c).ckpt
  | @recv c0 id0 v0 vs hm hv hauth =>
    left
    by_cases hc : c = c0
    · subst hc; simp only [upd_same, resolve]; split <;> exact refl _
    · simpa [upd_other _ _ _ _ hc] using refl (s.cl c).ckpt
  | @save c0 m0 _ _ =>
    left
    by_cases hc : c = c0
    · subst hc; simpa [upd_same] using refl (s.cl c).ckpt
    · simpa [upd_other _ _ _ _ hc] using refl (s.cl c).ckpt
  | @crash c0 =>
    left
    by_cases hc : c = c0
    · subst hc; simpa [upd_same] using refl (s.cl c).ckpt
    · simpa [upd_other _ _ _ _ hc] using refl (s.cl c).ckpt
  | @restart c0 =>
    left
    by_cases hc : c = c0
    · subst hc; simpa [upd_same] using refl (s.cl c).ckpt
    · simpa [upd_other _ _ _ _ hc] using refl (s.cl c).ckpt
  | @authExpire c0 _ =>
    left
    by_cases hc : c = c0
    · subst hc; simpa [upd_same] using refl (s.cl c).ckpt
    · simpa [upd_other _ _ _ _ hc] using refl (s.cl c).ckpt
  | @authRefresh c0 _ =>
    left
    by_cases hc : c = c0
    · subst hc; simpa [upd_same] using refl (s.cl c).ckpt
    · simpa [upd_other _ _ _ _ hc] using refl (s.cl c).ckpt
  | @signIn c0 _ =>
    left
    by_cases hc : c = c0
    · subst hc; simpa [upd_same] using refl (s.cl c).ckpt
    · simpa [upd_other _ _ _ _ hc] using refl (s.cl c).ckpt
  | _ => left; exact refl _

theorem stale_merge_noop {s s' : Sys} {c ck : Nat} {S : DB}
    (h : Step s (Act.merge c ck S) s') (hs : isFresh (s.cl c).ckpt ck = false) :
    s'.cl = s.cl := by
  cases h with
  | merge hm => simp [merge_stale_identity _ _ _ hs, upd_self]


end syncproofs
